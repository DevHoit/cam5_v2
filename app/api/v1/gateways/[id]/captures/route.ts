import type { NextRequest } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { captureStatus, CaptureRequestError, parseCaptureRequest, pruneGatewayCaptures } from "../../../../../../db/gateway-captures";
import { auditLogs, gatewayCaptures, gateways, users } from "../../../../../../db/schema";
import { apiErrorResponse, ApiError, requestMetadata, requireApiSession } from "../../../_lib/auth";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAFF_ONLY = "Solo el personal de HOIT puede pedir capturas crudas del gateway.";

async function gatewayOfActiveSite(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await requireApiSession(request, "settings.read");
  if (!session.user.platformStaff) throw new ApiError(403, STAFF_ONLY);
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) throw new ApiError(404, "El gateway no existe.");
  const [gateway] = await session.db.select({ id: gateways.id, code: gateways.code }).from(gateways)
    .where(and(eq(gateways.id, id), eq(gateways.siteId, session.user.siteId))).limit(1);
  if (!gateway) throw new ApiError(404, "El gateway no existe en el sitio activo.");
  return { ...session, gateway };
}

/** Últimas capturas del gateway (sin el contenido; se descarga aparte). */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { db, gateway } = await gatewayOfActiveSite(request, context);
    const rows = await db.select({
      id: gatewayCaptures.id,
      status: gatewayCaptures.status,
      durationSeconds: gatewayCaptures.durationSeconds,
      scanStart: gatewayCaptures.scanStart,
      scanEnd: gatewayCaptures.scanEnd,
      requestedAt: gatewayCaptures.requestedAt,
      completedAt: gatewayCaptures.completedAt,
      sizeBytes: gatewayCaptures.sizeBytes,
      requestedBy: users.displayName,
    }).from(gatewayCaptures)
      .leftJoin(users, eq(users.id, gatewayCaptures.requestedBy))
      .where(eq(gatewayCaptures.gatewayId, gateway.id))
      .orderBy(desc(gatewayCaptures.requestedAt))
      .limit(10);
    const now = new Date();
    return Response.json({ captures: rows.map((row) => ({ ...row, status: captureStatus(row, now) })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/**
 * Pide una captura: {"durationMinutes": 30, "scanStart": 0, "scanEnd": 2000}. El gateway la recibe
 * en la respuesta de su próximo envío (≤ 1 min) y sube el texto al terminar. Una solicitud anterior
 * que el equipo aún no entregó queda cancelada.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { db, user, gateway } = await gatewayOfActiveSite(request, context);
    let parsed: ReturnType<typeof parseCaptureRequest>;
    try {
      parsed = parseCaptureRequest(await request.json().catch(() => null));
    } catch (error) {
      if (error instanceof CaptureRequestError) throw new ApiError(400, error.message);
      throw error;
    }
    const metadata = requestMetadata(request);
    const created = await db.transaction(async (tx) => {
      await tx.update(gatewayCaptures).set({ status: "cancelled", completedAt: new Date() })
        .where(and(eq(gatewayCaptures.gatewayId, gateway.id), eq(gatewayCaptures.status, "requested")));
      const [row] = await tx.insert(gatewayCaptures).values({ gatewayId: gateway.id, requestedBy: user.id, ...parsed }).returning({
        id: gatewayCaptures.id,
        status: gatewayCaptures.status,
        durationSeconds: gatewayCaptures.durationSeconds,
        scanStart: gatewayCaptures.scanStart,
        scanEnd: gatewayCaptures.scanEnd,
        requestedAt: gatewayCaptures.requestedAt,
      });
      await tx.insert(auditLogs).values({
        siteId: user.siteId,
        actorUserId: user.id,
        action: "gateway.capture_request",
        resourceType: "gateway",
        resourceId: gateway.id,
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        after: { code: gateway.code, captureId: row.id, ...parsed },
      });
      return row;
    });
    await pruneGatewayCaptures(db, gateway.id).catch(() => 0);
    return Response.json({ capture: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
