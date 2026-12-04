import type { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { CAPTURE_LIMITS, pruneGatewayCaptures } from "../../../../../db/gateway-captures";
import { gatewayCaptures } from "../../../../../db/schema";
import { apiErrorResponse, ApiError } from "../../_lib/auth";
import { requireGatewayCredential } from "../_lib/auth";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El gateway sube el texto de una captura cruda terminada: POST /gateway/capture?id=UUID con el
 * archivo como cuerpo (text/plain). Volver a subir la misma captura responde "duplicate" sin cambios,
 * para que un reintento tras un corte no falle.
 */
export async function POST(request: NextRequest) {
  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > CAPTURE_LIMITS.maxBytes) throw new ApiError(413, "La captura supera el máximo de 4 MiB.");
    const { db, credential } = await requireGatewayCredential(request);
    const id = request.nextUrl.searchParams.get("id") ?? "";
    if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de captura inválido.");
    const content = await request.text();
    const sizeBytes = new TextEncoder().encode(content).byteLength;
    if (sizeBytes > CAPTURE_LIMITS.maxBytes) throw new ApiError(413, "La captura supera el máximo de 4 MiB.");
    if (!content.trim()) throw new ApiError(400, "La captura está vacía.");

    const [capture] = await db.select({ id: gatewayCaptures.id, status: gatewayCaptures.status }).from(gatewayCaptures)
      .where(and(eq(gatewayCaptures.id, id), eq(gatewayCaptures.gatewayId, credential.gatewayId))).limit(1);
    if (!capture) throw new ApiError(404, "La captura no existe para este gateway.");
    if (capture.status === "uploaded") return Response.json({ status: "duplicate" }, { headers: { "Cache-Control": "no-store" } });
    if (capture.status !== "requested") throw new ApiError(409, "La captura fue cancelada.");

    // El texto se guarda sin bytes nulos (Postgres no los admite en text).
    await db.update(gatewayCaptures).set({ status: "uploaded", completedAt: new Date(), sizeBytes, content: content.replace(/\u0000/g, "") })
      .where(eq(gatewayCaptures.id, id));
    await pruneGatewayCaptures(db, credential.gatewayId).catch(() => 0);
    return Response.json({ status: "accepted", sizeBytes }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
