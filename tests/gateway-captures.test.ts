import assert from "node:assert/strict";
import test from "node:test";
import { eq } from "drizzle-orm";
import { CAPTURE_LIMITS, pruneGatewayCaptures } from "../db/gateway-captures";
import { seedCam5Database } from "../db/seed";
import * as schema from "../db/schema";
import { createMigratedTestDatabase } from "./helpers/database";

const DAY = 86_400_000;

test("automatic cleanup removes captures older than 30 days but always keeps the latest 5", async () => {
  const { client, db } = await createMigratedTestDatabase();
  try {
    await seedCam5Database(db, { log: false });
    const [gateway] = await db.select().from(schema.gateways).limit(1);
    const [other] = await db.insert(schema.gateways).values({ siteId: gateway.siteId, code: "GW-PRUEBA-2", name: "Otro gateway" }).returning();
    const now = new Date("2026-12-04T12:00:00Z");
    const capture = (gatewayId: string, ageDays: number) => ({
      gatewayId, status: "uploaded", durationSeconds: 1800, scanStart: 0, scanEnd: 2000,
      requestedAt: new Date(now.getTime() - ageDays * DAY), completedAt: new Date(now.getTime() - ageDays * DAY), sizeBytes: 10, content: "x",
    });
    // 3 recientes y 5 antiguas: se conservan las 3 recientes + 2 antiguas (las 5 más nuevas); se borran 3.
    await db.insert(schema.gatewayCaptures).values([1, 2, 3, 40, 41, 42, 43, 44].map((age) => capture(gateway.id, age)));
    await db.insert(schema.gatewayCaptures).values([50, 60].map((age) => capture(other.id, age)));

    assert.equal(await pruneGatewayCaptures(db, gateway.id, now), 3);
    const kept = await db.select({ requestedAt: schema.gatewayCaptures.requestedAt }).from(schema.gatewayCaptures)
      .where(eq(schema.gatewayCaptures.gatewayId, gateway.id));
    assert.deepEqual(kept.map((row) => Math.round((now.getTime() - row.requestedAt.getTime()) / DAY)).sort((a, b) => a - b), [1, 2, 3, 40, 41]);
    assert.equal(kept.length, CAPTURE_LIMITS.keepLatest);
    const others = await db.select().from(schema.gatewayCaptures).where(eq(schema.gatewayCaptures.gatewayId, other.id));
    assert.equal(others.length, 2, "another gateway's captures are untouched");
    assert.equal(await pruneGatewayCaptures(db, gateway.id, now), 0, "running again removes nothing");
  } finally {
    await client.close();
  }
});
