import type { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { captureStatus } from "../../../../../../../db/gateway-captures";
import { auditLogs, gatewayCaptures, gateways } from "../../../../../../../db/schema";
import { apiErrorResponse, ApiError, requestMetadata, requireApiSession } from "../../../../_lib/auth";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function captureOfActiveSite(request: NextRequest, context: { params: Promise<{ id: string; captureId: string }> }) {
  const session = await requireApiSession(request, "settings.read");
  if (!session.user.platformStaff) throw new ApiError(403, "Solo el personal de HOIT puede ver capturas crudas del gateway.");
  const { id, captureId } = await context.params;
  if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(captureId)) throw new ApiError(404, "La captura no existe.");
  const [row] = await session.db.select({
    id: gatewayCaptures.id,
    status: gatewayCaptures.status,
    content: gatewayCaptures.content,
    requestedAt: gatewayCaptures.requestedAt,
    sizeBytes: gatewayCaptures.sizeBytes,
    gatewayId: gateways.id,
    gatewayCode: gateways.code,
  }).from(gatewayCaptures)
    .innerJoin(gateways, eq(gateways.id, gatewayCaptures.gatewayId))
    .where(and(eq(gatewayCaptures.id, captureId), eq(gateways.id, id), eq(gateways.siteId, session.user.siteId)))
    .limit(1);
  if (!row) throw new ApiError(404, "La captura no existe en el sitio activo.");
  return { ...session, capture: row };
}

/** Descarga el texto de una captura terminada. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string; captureId: string }> }) {
  try {
    const { capture } = await captureOfActiveSite(request, context);
    if (capture.status !== "uploaded" || capture.content === null) throw new ApiError(409, "La captura aún no llega desde el gateway.");
    const stamp = capture.requestedAt.toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const filename = `captura-${capture.gatewayCode}-${stamp}.txt`.replace(/[^A-Za-z0-9._-]/g, "_");
    return new Response(capture.content, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/**
 * Una captura que el gateway aún puede entregar se cancela; una terminada, cancelada o vencida se
 * borra del portal (el gateway ya no guarda nada: borra su archivo al subirlo).
 */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string; captureId: string }> }) {
  try {
    const { db, user, capture } = await captureOfActiveSite(request, context);
    if (captureStatus(capture) === "requested") {
      await db.update(gatewayCaptures).set({ status: "cancelled", completedAt: new Date() }).where(eq(gatewayCaptures.id, capture.id));
      return Response.json({ status: "cancelled" }, { headers: { "Cache-Control": "no-store" } });
    }
    const metadata = requestMetadata(request);
    await db.transaction(async (tx) => {
      await tx.delete(gatewayCaptures).where(eq(gatewayCaptures.id, capture.id));
      await tx.insert(auditLogs).values({
        siteId: user.siteId,
        actorUserId: user.id,
        action: "gateway.capture_delete",
        resourceType: "gateway",
        resourceId: capture.gatewayId,
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        before: { code: capture.gatewayCode, captureId: capture.id, status: capture.status, sizeBytes: capture.sizeBytes },
      });
    });
    return Response.json({ status: "deleted" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
