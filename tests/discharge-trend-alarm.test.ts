import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { cam5OperationalChannels, DISCHARGE_TREND_DEFAULTS } from "../app/cam5-model";
import { evaluateAlarmReadings } from "../db/alarm-engine";
import { seedCam5Database } from "../db/seed";
import * as schema from "../db/schema";
import { createMigratedTestDatabase } from "./helpers/database";

test("CAM5 discharge channels alarm on the φ trend, not on the instantaneous value", () => {
  const byId = new Map(cam5OperationalChannels.map((channel) => [channel.id, channel]));
  assert.equal(byId.get("PD1")?.alarmEnabled, false, "PD Total keeps its reading but does not alarm");
  assert.equal(byId.get("SD1")?.alarmEnabled, false);
  // Registros del manual R1.6: Alpha SD1 499, Alpha PD1 503, Beta PD1 511, Phi SD1 515, Phi PD1 519, Phi PD4 522.
  assert.equal(byId.get("SD1A")?.nativeRegister, 499);
  assert.equal(byId.get("PD1A")?.nativeRegister, 503);
  assert.equal(byId.get("PD1B")?.nativeRegister, 511);
  assert.equal(byId.get("SD1F")?.nativeRegister, 515);
  assert.equal(byId.get("PD1F")?.nativeRegister, 519);
  assert.equal(byId.get("PD4F")?.nativeRegister, 522);
  assert.equal(byId.get("PD1F")?.alarmEnabled, true);
  assert.equal(byId.get("PD3F")?.alarmEnabled, false, "ports without a configured antenna stay off");
  assert.equal(byId.get("PD1B")?.alarmEnabled, false);
  assert.equal(byId.get("PD1F")?.warningDefault, DISCHARGE_TREND_DEFAULTS.phiWarning);
  assert.equal(byId.get("PD1F")?.criticalDefault, DISCHARGE_TREND_DEFAULTS.phiCritical);
});

test("a high instantaneous PD does not alarm; a rising φ does", async () => {
  const { client, db } = await createMigratedTestDatabase();
  try {
    await seedCam5Database(db, { log: false });
    const [device] = await db.select().from(schema.devices).limit(1);
    const rows = await db.select({ id: schema.channels.id, code: schema.channels.code }).from(schema.channels)
      .where(and(eq(schema.channels.deviceId, device.id), inArray(schema.channels.code, ["PD1", "PD1F"])));
    const id = Object.fromEntries(rows.map((row) => [row.code, row.id]));
    const reading = (channelId: string, value: number) => ({ channelId, value, quality: "good" as const, qualityFlags: [] });
    for (let sample = 0; sample < 3; sample++) {
      await evaluateAlarmReadings(db, device.assetId, [reading(id.PD1, 900), reading(id.PD1F, 20)], new Date(Date.UTC(2026, 11, 9, 12, sample)));
    }
    assert.equal((await db.select().from(schema.alarms)).length, 0, "PD 900 with a flat φ = 20 opens nothing");
    for (let sample = 3; sample < 6; sample++) {
      await evaluateAlarmReadings(db, device.assetId, [reading(id.PD1, 900), reading(id.PD1F, 120)], new Date(Date.UTC(2026, 11, 9, 12, sample)));
    }
    const opened = await db.select().from(schema.alarms);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].channelId, id.PD1F);
    assert.equal(opened[0].severity, "critical");
  } finally {
    await client.close();
  }
});

test("the migration adds the trend channels to existing CAM5s and retires instantaneous discharge alarms", async () => {
  const { client, db } = await createMigratedTestDatabase();
  try {
    await seedCam5Database(db, { log: false });
    const [device] = await db.select().from(schema.devices).limit(1);
    // Estado anterior: sin canales de tendencia, PD1 alarmando por valor instantáneo y PD3 sin antena.
    const trendIds = (await db.select({ id: schema.channels.id }).from(schema.channels)
      .where(and(eq(schema.channels.deviceId, device.id), inArray(schema.channels.metric, ["alpha", "beta", "phi"])))).map((row) => row.id);
    await db.delete(schema.alarmRules).where(inArray(schema.alarmRules.channelId, trendIds));
    await db.delete(schema.channels).where(inArray(schema.channels.id, trendIds));
    const [pd1] = await db.select().from(schema.channels).where(and(eq(schema.channels.deviceId, device.id), eq(schema.channels.code, "PD1")));
    const [rule] = await db.update(schema.alarmRules).set({ enabled: true }).where(eq(schema.alarmRules.channelId, pd1.id)).returning();
    const [alarm] = await db.insert(schema.alarms).values({
      siteId: (await db.select().from(schema.sites).limit(1))[0].id, assetId: device.assetId, channelId: pd1.id, ruleId: rule.id,
      code: "AL-PD1-TEST", kind: "threshold", severity: "critical", status: "open", title: "Umbral crítico superado · PD1", detail: "PD1",
      openedAt: new Date("2026-12-08T12:00:00Z"), lastObservedAt: new Date("2026-12-08T12:00:00Z"),
    }).returning();
    await db.insert(schema.alarmRuleStates).values({ ruleId: rule.id, activeAlarmId: alarm.id, currentSeverity: "critical", breachCount: 3 });

    const migration = await readFile(new URL("../drizzle/0028_discharge_trend_alarms.sql", import.meta.url), "utf8");
    await client.exec(migration.replaceAll("--> statement-breakpoint", ""));

    const trend = await db.select({ code: schema.channels.code, enabled: schema.channels.enabled, ruleEnabled: schema.alarmRules.enabled, warning: schema.alarmRules.warningThreshold })
      .from(schema.channels)
      .innerJoin(schema.alarmRules, eq(schema.alarmRules.channelId, schema.channels.id))
      .where(and(eq(schema.channels.deviceId, device.id), inArray(schema.channels.metric, ["alpha", "beta", "phi"])));
    assert.equal(trend.length, 24);
    const byCode = new Map(trend.map((row) => [row.code, row]));
    assert.deepEqual({ ...byCode.get("PD1F") }, { code: "PD1F", enabled: true, ruleEnabled: true, warning: "50.000000" });
    assert.equal(byCode.get("PD1B")?.ruleEnabled, false);
    assert.equal(byCode.get("PD3F")?.enabled, false, "follows the PD3 Total channel, which has no antenna");
    assert.equal(byCode.get("PD3F")?.ruleEnabled, false);

    const [pd1Rule] = await db.select().from(schema.alarmRules).where(eq(schema.alarmRules.channelId, pd1.id));
    assert.equal(pd1Rule.enabled, false);
    const [resolved] = await db.select().from(schema.alarms).where(eq(schema.alarms.id, alarm.id));
    assert.equal(resolved.status, "resolved");
    const [state] = await db.select().from(schema.alarmRuleStates).where(eq(schema.alarmRuleStates.ruleId, rule.id));
    assert.equal(state.activeAlarmId, null);
    const events = await db.select().from(schema.alarmEvents).where(eq(schema.alarmEvents.alarmId, alarm.id));
    assert.equal(events[0]?.eventType, "resolved_automatically");

    await client.exec(migration.replaceAll("--> statement-breakpoint", ""));
    const again = await db.select({ id: schema.channels.id }).from(schema.channels)
      .where(and(eq(schema.channels.deviceId, device.id), inArray(schema.channels.metric, ["alpha", "beta", "phi"])));
    assert.equal(again.length, 24, "running it twice adds nothing");

    // 0029: nombres cortos, φ primero y los nombres editados a mano se respetan.
    await db.update(schema.channels).set({ name: "Mi nombre" }).where(and(eq(schema.channels.deviceId, device.id), eq(schema.channels.code, "SD1B")));
    const renames = await readFile(new URL("../drizzle/0029_discharge_trend_names.sql", import.meta.url), "utf8");
    await client.exec(renames.replaceAll("--> statement-breakpoint", ""));
    const named = new Map((await db.select({ code: schema.channels.code, name: schema.channels.name, order: schema.channels.displayOrder }).from(schema.channels)
      .where(eq(schema.channels.deviceId, device.id))).map((row) => [row.code, row]));
    assert.equal(named.get("PD1F")?.name, "Tendencia φ · PD UHF 01");
    assert.equal(named.get("SD2A")?.name, "Promedio corto α · SD UHF 02");
    assert.equal(named.get("SD1B")?.name, "Mi nombre");
    const expected = new Map(cam5OperationalChannels.map((channel, index) => [channel.id, { name: channel.label, order: index }]));
    for (const code of ["PD1F", "SD3F", "PD1B", "PD4A"]) {
      assert.equal(named.get(code)?.name, expected.get(code)?.name, `${code} matches a freshly provisioned CAM5`);
      assert.equal(named.get(code)?.order, expected.get(code)?.order, `${code} order matches a freshly provisioned CAM5`);
    }
  } finally {
    await client.close();
  }
});
