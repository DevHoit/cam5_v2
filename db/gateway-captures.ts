import { and, desc, eq, gt, inArray, lt, notInArray } from "drizzle-orm";
import type { Cam5Database } from "./index";
import { gatewayCaptures } from "./schema";

/**
 * Captura cruda del gateway: el personal de HOIT la pide desde el portal, el gateway la recibe en la
 * respuesta de su próximo envío (heartbeat o lote, ≤ 1 min), guarda durante unos minutos las tramas
 * Modbus en hexadecimal y un barrido de registros de cada controlador, y sube el texto al terminar.
 */
export const CAPTURE_LIMITS = {
  minMinutes: 5,
  maxMinutes: 60,
  defaultMinutes: 30,
  maxRegister: 65_535,
  maxScanRegisters: 5_000,
  /** Tamaño máximo del texto que sube el gateway. */
  maxBytes: 4 * 1024 * 1024,
  /** Una solicitud sin respuesta del equipo deja de ofrecerse después de este plazo. */
  offerHours: 6,
  /** Limpieza automática: se borran las capturas de más de estos días… */
  retentionDays: 30,
  /** …salvo las más recientes de cada gateway, que se conservan siempre. */
  keepLatest: 5,
};

export type CaptureOffer = { id: string; durationSeconds: number; scanStart: number; scanEnd: number };

export class CaptureRequestError extends Error {}

export function parseCaptureRequest(body: unknown) {
  const value = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const integer = (input: unknown, fallback: number, label: string, min: number, max: number) => {
    const number = input === undefined || input === null || input === "" ? fallback : Number(input);
    if (!Number.isInteger(number) || number < min || number > max) throw new CaptureRequestError(`${label} debe ser un entero entre ${min} y ${max}.`);
    return number;
  };
  const minutes = integer(value.durationMinutes, CAPTURE_LIMITS.defaultMinutes, "La duración", CAPTURE_LIMITS.minMinutes, CAPTURE_LIMITS.maxMinutes);
  const scanStart = integer(value.scanStart, 0, "El inicio del barrido", 0, CAPTURE_LIMITS.maxRegister);
  const scanEnd = integer(value.scanEnd, 2_000, "El fin del barrido", scanStart, CAPTURE_LIMITS.maxRegister);
  if (scanEnd - scanStart + 1 > CAPTURE_LIMITS.maxScanRegisters) {
    throw new CaptureRequestError(`El barrido admite hasta ${CAPTURE_LIMITS.maxScanRegisters} registros.`);
  }
  return { durationSeconds: minutes * 60, scanStart, scanEnd };
}

/** La captura pendiente más reciente del gateway, para incluirla en sus respuestas. */
export async function pendingCaptureOffer(db: Cam5Database, gatewayId: string, now = new Date()): Promise<CaptureOffer | null> {
  const since = new Date(now.getTime() - CAPTURE_LIMITS.offerHours * 3_600_000);
  const [row] = await db.select({
    id: gatewayCaptures.id,
    durationSeconds: gatewayCaptures.durationSeconds,
    scanStart: gatewayCaptures.scanStart,
    scanEnd: gatewayCaptures.scanEnd,
  }).from(gatewayCaptures)
    .where(and(eq(gatewayCaptures.gatewayId, gatewayId), eq(gatewayCaptures.status, "requested"), gt(gatewayCaptures.requestedAt, since)))
    .orderBy(desc(gatewayCaptures.requestedAt))
    .limit(1);
  return row ?? null;
}

/** Estado visible: una solicitud que el equipo no entregó dentro del plazo se muestra vencida. */
export function captureStatus(row: { status: string; requestedAt: Date }, now = new Date()) {
  if (row.status === "requested" && now.getTime() - row.requestedAt.getTime() > CAPTURE_LIMITS.offerHours * 3_600_000) return "expired";
  return row.status;
}

/**
 * Borra las capturas del gateway de más de 30 días, conservando siempre las 5 más recientes y la
 * solicitud que el equipo aún podría entregar. Devuelve cuántas borró.
 */
export async function pruneGatewayCaptures(db: Cam5Database, gatewayId: string, now = new Date()) {
  const latest = await db.select({ id: gatewayCaptures.id }).from(gatewayCaptures)
    .where(eq(gatewayCaptures.gatewayId, gatewayId))
    .orderBy(desc(gatewayCaptures.requestedAt))
    .limit(CAPTURE_LIMITS.keepLatest);
  const cutoff = new Date(now.getTime() - CAPTURE_LIMITS.retentionDays * 86_400_000);
  const old = await db.select({ id: gatewayCaptures.id }).from(gatewayCaptures)
    .where(and(
      eq(gatewayCaptures.gatewayId, gatewayId),
      lt(gatewayCaptures.requestedAt, cutoff),
      latest.length ? notInArray(gatewayCaptures.id, latest.map((row) => row.id)) : undefined,
    ));
  if (!old.length) return 0;
  await db.delete(gatewayCaptures).where(inArray(gatewayCaptures.id, old.map((row) => row.id)));
  return old.length;
}
