import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { Cam5Database } from "../db/index";
import { processNotificationQueue, queueAlarmNotifications, retryDelayMinutes, sendNotification } from "../db/notification-engine";
import * as schema from "../db/schema";

async function notificationDatabase() {
  const client = new PGlite();
  for (const filename of ["0000_cam5_initial_schema.sql", "0001_eager_blockbuster.sql", "0002_sparkling_wallow.sql", "0003_rich_charles_xavier.sql", "0004_windy_gauntlet.sql", "0005_milky_caretaker.sql", "0006_smiling_frightful_four.sql", "0007_big_frightful_four.sql", "0008_sloppy_mister_sinister.sql", "0009_cuddly_infant_terrible.sql", "0010_robust_wallop.sql", "0011_dear_prima.sql", "0012_login_lockout.sql", "0013_client_logo.sql", "0014_modbus_tcp_device_identity.sql", "0015_client_suspension.sql", "0016_gateway_releases.sql", "0017_client_licenses.sql", "0018_site_reports.sql", "0019_measurement_quantities_ble.sql", "0020_point_types.sql", "0021_point_range_states.sql", "0022_pm5330_template.sql", "0023_client_all_sites.sql", "0024_hoit_test_accounts.sql", "0025_user_invitations.sql", "0026_point_delta_states.sql", "0027_gateway_captures.sql", "0028_discharge_trend_alarms.sql", "0029_discharge_trend_names.sql"]) {
    const migration = await readFile(new URL(`../drizzle/${filename}`, import.meta.url), "utf8");
    await client.exec(migration.replaceAll("--> statement-breakpoint", ""));
  }
  return { client, db: drizzle(client, { schema }) };
}

const publicResolver = async () => ["203.0.113.10"];

test("queues one deduplicated delivery per eligible policy and delivers it through the configured webhook", async () => {
  const { client, db } = await notificationDatabase();
  try {
    const [customer] = await db.insert(schema.clients).values({ code: "ACME", name: "ACME" }).returning();
    const [site] = await db.insert(schema.sites).values({ clientId: customer.id, code: "NORTE", name: "Norte" }).returning();
    const [asset] = await db.insert(schema.assets).values({ siteId: site.id, code: "MCC-01", name: "Alimentador" }).returning();
    const now = new Date("2026-09-06T12:00:00.000Z");
    const [alarm] = await db.insert(schema.alarms).values({ siteId: site.id, assetId: asset.id, code: "AL-001", kind: "threshold", severity: "critical", title: "Temperatura crítica", openedAt: now, lastObservedAt: now }).returning();
    const [alarmEvent] = await db.insert(schema.alarmEvents).values({ alarmId: alarm.id, eventType: "opened" }).returning();
    const [endpoint] = await db.insert(schema.notificationEndpoints).values({ siteId: site.id, name: "CMMS", kind: "webhook", configuration: { url: "https://cmms.example.test/events", destination: "CMMS" } }).returning();
    await db.insert(schema.notificationPolicies).values({ siteId: site.id, endpointId: endpoint.id, name: "Críticas", minimumSeverity: "critical", filters: { alarmKinds: ["threshold"], notifyOnRecovery: true } });
    const engineDb = db as unknown as Cam5Database;

    assert.equal(await queueAlarmNotifications(engineDb, { siteId: site.id, alarmId: alarm.id, alarmEventId: alarmEvent.id, severity: "critical", kind: "threshold", eventType: "opened", occurredAt: now }), 1);
    assert.equal(await queueAlarmNotifications(engineDb, { siteId: site.id, alarmId: alarm.id, alarmEventId: alarmEvent.id, severity: "critical", kind: "threshold", eventType: "opened", occurredAt: now }), 0);

    let body = "";
    const result = await processNotificationQueue(engineDb, { now, includeRepeats: false, resolveHost: publicResolver, fetchImpl: async (_input, init) => { body = String(init?.body || ""); return new Response(null, { status: 204, headers: { "x-request-id": "provider-1" } }); } });
    assert.deepEqual(result, { recovered: 0, repeated: 0, processed: 1, delivered: 1, failed: 0 });
    assert.match(body, /Temperatura crítica/);
    const [delivery] = await db.select().from(schema.notificationDeliveries).where(eq(schema.notificationDeliveries.alarmId, alarm.id));
    assert.equal(delivery.status, "delivered");
    assert.equal(delivery.attemptCount, 1);
    assert.equal(delivery.providerMessageId, "provider-1");
  } finally {
    await client.close();
  }
});

test("records provider failures and applies bounded exponential retry delays", async () => {
  const { client, db } = await notificationDatabase();
  try {
    const [customer] = await db.insert(schema.clients).values({ code: "FAIL", name: "Fail" }).returning();
    const [site] = await db.insert(schema.sites).values({ clientId: customer.id, code: "SUR", name: "Sur" }).returning();
    const [endpoint] = await db.insert(schema.notificationEndpoints).values({ siteId: site.id, name: "Webhook", kind: "webhook", configuration: { url: "https://fail.example.test/events" } }).returning();
    const now = new Date("2026-09-06T13:00:00.000Z");
    const [delivery] = await db.insert(schema.notificationDeliveries).values({ endpointId: endpoint.id, subject: "Prueba", payload: { title: "Falla" }, scheduledAt: now, nextAttemptAt: now }).returning();
    const result = await processNotificationQueue(db as unknown as Cam5Database, { now, includeRepeats: false, resolveHost: publicResolver, fetchImpl: async () => new Response(null, { status: 503 }) });
    assert.equal(result.failed, 1);
    const [failed] = await db.select().from(schema.notificationDeliveries).where(eq(schema.notificationDeliveries.id, delivery.id));
    assert.equal(failed.status, "failed");
    assert.equal(failed.attemptCount, 1);
    assert.equal(failed.nextAttemptAt.toISOString(), "2026-09-06T13:05:00.000Z");
    assert.equal(retryDelayMinutes(1), 5);
    assert.equal(retryDelayMinutes(2), 10);
    assert.equal(retryDelayMinutes(10), 60);
  } finally {
    await client.close();
  }
});

test("signs webhook payloads without exposing the signing secret", async () => {
  let signature = "";
  await sendNotification(
    { kind: "webhook", configuration: { url: "https://signed.example.test/events" }, secretReference: "NOTIFY_HOOK_SECRET" },
    { subject: "Evento", payload: { alarmCode: "AL-002" } },
    { environment: { NODE_ENV: "test", NOTIFY_HOOK_SECRET: "super-secret" }, resolveHost: publicResolver, fetchImpl: async (_input, init) => { signature = new Headers(init?.headers).get("X-HoitLive-Signature") || ""; return new Response(null, { status: 200 }); } },
  );
  assert.match(signature, /^sha256=[a-f0-9]{64}$/);
  assert.doesNotMatch(signature, /super-secret/);
});

test("refuses secret references outside the NOTIFY_ prefix and never echoes server secrets", async () => {
  const environment = { NODE_ENV: "test", CRON_SECRET: "cron-secret-value", NOTIFY_TEAMS_OPS: "not-a-url-secret-value" } as NodeJS.ProcessEnv;
  let called = false;
  const fetchImpl = async () => { called = true; return new Response(null, { status: 200 }); };
  const message = { subject: "Evento", payload: {} };

  // Teams apuntando a una variable del servidor (antes devolvía "Failed to parse URL from <valor>").
  const teamsError = await sendNotification({ kind: "teams", configuration: { channel: "Ops" }, secretReference: "CRON_SECRET" }, message, { environment, fetchImpl })
    .then(() => null, (error: unknown) => error as Error);
  assert.match(String(teamsError?.message), /no está permitida/);
  assert.doesNotMatch(String(teamsError?.message), /cron-secret-value/);

  // Firma HMAC con una variable del servidor.
  await assert.rejects(
    sendNotification({ kind: "webhook", configuration: { url: "https://hooks.example.test/events" }, secretReference: "CRON_SECRET" }, message, { environment, resolveHost: publicResolver, fetchImpl }),
    /no está permitida/,
  );

  // Variable permitida pero con un valor que no es un webhook de Teams: se nombra la variable, no su valor.
  const invalidUrlError = await sendNotification({ kind: "teams", configuration: { channel: "Ops" }, secretReference: "NOTIFY_TEAMS_OPS" }, message, { environment, fetchImpl })
    .then(() => null, (error: unknown) => error as Error);
  assert.match(String(invalidUrlError?.message), /NOTIFY_TEAMS_OPS no contiene una URL HTTPS de webhook de Microsoft Teams/);
  assert.doesNotMatch(String(invalidUrlError?.message), /not-a-url-secret-value/);
  assert.equal(called, false);
});

test("delivers Teams messages only to Microsoft webhook hosts", async () => {
  let target = "";
  await sendNotification(
    { kind: "teams", configuration: { channel: "Ops" }, secretReference: "NOTIFY_TEAMS_OPS" },
    { subject: "Evento", payload: {} },
    { environment: { NODE_ENV: "test", NOTIFY_TEAMS_OPS: "https://empresa.webhook.office.com/webhookb2/abc" }, fetchImpl: async (input) => { target = String(input); return new Response(null, { status: 200 }); } },
  );
  assert.equal(target, "https://empresa.webhook.office.com/webhookb2/abc");
  await assert.rejects(
    sendNotification(
      { kind: "teams", configuration: { channel: "Ops" }, secretReference: "NOTIFY_TEAMS_OPS" },
      { subject: "Evento", payload: {} },
      { environment: { NODE_ENV: "test", NOTIFY_TEAMS_OPS: "https://attacker.example.test/collect" }, fetchImpl: async () => new Response(null, { status: 200 }) },
    ),
    /no contiene una URL HTTPS de webhook de Microsoft Teams/,
  );
});

test("stores only safe error messages when a delivery fails unexpectedly", async () => {
  const { client, db } = await notificationDatabase();
  try {
    const [customer] = await db.insert(schema.clients).values({ code: "SEGURO", name: "Seguro" }).returning();
    const [site] = await db.insert(schema.sites).values({ clientId: customer.id, code: "SEG", name: "Seguro" }).returning();
    const [endpoint] = await db.insert(schema.notificationEndpoints).values({ siteId: site.id, name: "Webhook", kind: "webhook", configuration: { url: "https://boom.example.test/events" } }).returning();
    const now = new Date("2026-09-06T13:00:00.000Z");
    const [delivery] = await db.insert(schema.notificationDeliveries).values({ endpointId: endpoint.id, subject: "Prueba", payload: { title: "Falla" }, scheduledAt: now, nextAttemptAt: now }).returning();
    const originalConsoleError = console.error;
    console.error = () => {};
    try {
      await processNotificationQueue(db as unknown as Cam5Database, {
        now,
        includeRepeats: false,
        resolveHost: publicResolver,
        fetchImpl: async () => { throw new TypeError("Failed to parse URL from leaked-secret-value"); },
      });
    } finally {
      console.error = originalConsoleError;
    }
    const [failed] = await db.select().from(schema.notificationDeliveries).where(eq(schema.notificationDeliveries.id, delivery.id));
    assert.equal(failed.status, "failed");
    assert.equal(failed.errorMessage, "No fue posible conectar con el webhook.");
    assert.doesNotMatch(String(failed.errorMessage), /leaked-secret-value/);
  } finally {
    await client.close();
  }
});

test("sends a responsive branded email with a plain-text fallback", async () => {
  let providerBody: Record<string, unknown> = {};
  const result = await sendNotification(
    { kind: "email", configuration: { recipients: ["operaciones@example.test"] }, secretReference: null },
    {
      subject: "Nueva alarma · AL-003",
      payload: {
        eventType: "opened",
        severity: "critical",
        kind: "threshold",
        alarmCode: "AL-003",
        title: "Temperatura <script>alert('x')</script>",
        detail: "Umbral crítico superado en la barra principal.",
        site: "Subestación Norte",
        asset: "MCC-01 · Alimentador Norte",
        channel: "T01 · Barra fase L1",
        occurredAt: "2026-09-08T03:15:00.000Z",
        timezone: "America/Santiago",
        portalUrl: "https://cam5v2.vercel.app/?view=alarms&record=alarm-3",
      },
    },
    {
      environment: { NODE_ENV: "test", RESEND_API_KEY: "re_test", NOTIFICATION_FROM_EMAIL: "alarmas@example.test" },
      fetchImpl: async (_input, init) => {
        providerBody = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
        return Response.json({ id: "email-1" }, { status: 200 });
      },
    },
  );

  assert.equal(result.providerMessageId, "email-1");
  assert.match(String(providerBody.html), /HoitLive/);
  assert.match(String(providerBody.html), /Alarma crítica/);
  assert.match(String(providerBody.html), /Ver evento en HoitLive Core/);
  assert.match(String(providerBody.html), /&lt;script&gt;/);
  assert.doesNotMatch(String(providerBody.html), /<script>alert/);
  assert.match(String(providerBody.text), /Subestación Norte/);
});

test("refuses to deliver webhooks whose domain resolves to an internal address", async () => {
  let called = false;
  await assert.rejects(
    sendNotification(
      { kind: "webhook", configuration: { url: "https://127.0.0.1.nip.io/events" }, secretReference: null },
      { subject: "Evento", payload: {} },
      { resolveHost: async () => ["127.0.0.1"], fetchImpl: async () => { called = true; return new Response(null, { status: 200 }); } },
    ),
    /interna o privada/,
  );
  await assert.rejects(
    sendNotification(
      { kind: "webhook", configuration: { url: "https://mixed.example.test/events" }, secretReference: null },
      { subject: "Evento", payload: {} },
      { resolveHost: async () => ["203.0.113.10", "::ffff:10.0.0.5"], fetchImpl: async () => { called = true; return new Response(null, { status: 200 }); } },
    ),
    /interna o privada/,
  );
  await assert.rejects(
    sendNotification(
      { kind: "webhook", configuration: { url: "https://nx.example.test/events" }, secretReference: null },
      { subject: "Evento", payload: {} },
      { resolveHost: async () => { throw new Error("ENOTFOUND"); }, fetchImpl: async () => { called = true; return new Response(null, { status: 200 }); } },
    ),
    /resolver el dominio/,
  );
  assert.equal(called, false);
});

test("does not follow webhook redirects", async () => {
  let redirectMode: RequestRedirect | undefined;
  await assert.rejects(
    sendNotification(
      { kind: "webhook", configuration: { url: "https://hooks.example.test/events" }, secretReference: null },
      { subject: "Evento", payload: {} },
      { resolveHost: publicResolver, fetchImpl: async (_input, init) => { redirectMode = init?.redirect; return new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/latest/meta-data" } }); } },
    ),
    /redirección \(302\)/,
  );
  assert.equal(redirectMode, "manual");
});
