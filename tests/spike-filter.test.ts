import assert from "node:assert/strict";
import test from "node:test";
import { and, asc, eq } from "drizzle-orm";
import { ingestMeasurements, parseMeasurementPayload } from "../db/measurement-ingest";
import { provisionMeasurementDevice } from "../db/measurement-provisioning";
import { seedCam5Database } from "../db/seed";
import * as schema from "../db/schema";
import { isIsolatedSpike, SPIKE_FLAG, type SpikeHistoryEntry } from "../db/spike-filter";
import { createMigratedTestDatabase } from "./helpers/database";

const T0 = new Date("2026-12-03T20:30:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const good = (minutes: number, value: number): SpikeHistoryEntry => ({ recordedAt: at(minutes), value, good: true, spike: false });

test("a single out-of-line reading is a spike; small changes and metrics without a limit pass", () => {
  const history = [good(0, 22.4), good(1, 22.6)];
  assert.equal(isIsolatedSpike("temperature", 135.8, at(2), history), true);
  assert.equal(isIsolatedSpike("temperature", -40, at(2), history), true);
  assert.equal(isIsolatedSpike("temperature", 40, at(2), history), false);
  assert.equal(isIsolatedSpike("humidity", 95, at(2), [good(1, 60)]), true);
  assert.equal(isIsolatedSpike("humidity", 80, at(2), [good(1, 60)]), false);
  assert.equal(isIsolatedSpike("partial_discharge", 5000, at(2), [good(1, 10)]), false);
});

test("without a recent valid reference the value is accepted", () => {
  assert.equal(isIsolatedSpike("temperature", 135.8, at(2), []), false);
  assert.equal(isIsolatedSpike("temperature", 135.8, at(20), [good(0, 22)]), false);
  // Muestras inválidas intermedias no son referencia: se usa la última válida.
  const withInvalid = [good(0, 22), { recordedAt: at(1), value: null, good: false, spike: false }];
  assert.equal(isIsolatedSpike("temperature", 135.8, at(2), withInvalid), true);
});

test("a level that holds on the next reading is a real change", () => {
  const history = [good(0, 22), { recordedAt: at(1), value: 80, good: false, spike: true }];
  assert.equal(isIsolatedSpike("temperature", 81, at(2), history), false);
  assert.equal(isIsolatedSpike("temperature", 22.5, at(2), history), false);
  // Dos saltos seguidos en direcciones opuestas: el segundo también es inválido.
  assert.equal(isIsolatedSpike("temperature", -30, at(2), history), true);
});

test("BLE ingest stores an isolated spike as invalid, without alarm, and accepts a confirmed change", async () => {
  const { client, db } = await createMigratedTestDatabase();
  try {
    await seedCam5Database(db, { adminEmail: "admin@example.test", adminName: "Administrador", adminPassword: "Temporal-2026", log: false });
    const [site] = await db.select().from(schema.sites).limit(1);
    const [point] = await db.select().from(schema.assets).where(eq(schema.assets.siteId, site.id)).limit(1);
    const [gateway] = await db.insert(schema.gateways).values({ siteId: site.id, code: "HOIT-BLE-1A2B3C", name: "Mini gateway" }).returning();
    const context = { gatewayId: gateway.id, gatewayCode: gateway.code, siteId: site.id };
    const [model] = await db.select().from(schema.deviceModels).where(eq(schema.deviceModels.code, "BLE-KKM-TH"));
    const { device } = await db.transaction((tx) => provisionMeasurementDevice(tx, { gatewayId: gateway.id, assetId: point.id, modelId: model.id, externalId: "C3:00:00:1A:2B:3C", name: "Sensor" }));
    const [temperature] = await db.select().from(schema.channels).where(and(eq(schema.channels.deviceId, device.id), eq(schema.channels.metric, "temperature")));
    await db.update(schema.alarmRules).set({ warningThreshold: "30", criticalThreshold: "40", activationSamples: 1 }).where(eq(schema.alarmRules.channelId, temperature.id));

    const send = (minute: number, value: number) => {
      const now = at(minute);
      const payload = { gateway: "HOIT-BLE-1A2B3C", sequence: minute + 1, uptime_ms: (minute + 1) * 60_000, beacons: [{ mac: "C3:00:00:1A:2B:3C", temperature: value, humidity: 50, rssi: -70, age_ms: 0 }] };
      return ingestMeasurements(db, context, parseMeasurementPayload(payload, now), now);
    };
    await send(0, 22);
    await send(1, 22.3);
    const spike = await send(2, 135.8);
    assert.equal(spike.alarms.opened, 0, "un salto único no abre alarma aunque la regla exija 1 muestra");
    await send(3, 22.4);
    // Cambio real: el primer valor alto queda inválido, el segundo lo confirma y la alarma se abre.
    await send(4, 55);
    const confirmed = await send(5, 55.5);
    assert.equal(confirmed.alarms.opened, 1);

    const rows = await db.select({ value: schema.readings.value, quality: schema.readings.quality, flags: schema.readings.qualityFlags })
      .from(schema.readings).where(eq(schema.readings.channelId, temperature.id)).orderBy(asc(schema.readings.recordedAt));
    assert.deepEqual(rows.map((row) => [row.value === null ? null : Number(row.value), row.quality, row.flags.includes(SPIKE_FLAG)]), [
      [22, "good", false],
      [22.3, "good", false],
      [null, "bad", true],
      [22.4, "good", false],
      [null, "bad", true],
      [55.5, "good", false],
    ]);
  } finally {
    await client.close();
  }
});
