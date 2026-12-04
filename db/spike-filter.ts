import { and, desc, gte, inArray, lt } from "drizzle-orm";
import type { Cam5Database } from "./index";
import { readings } from "./schema";

/**
 * Filtro de saltos únicos en temperatura y humedad.
 *
 * Una lectura que se aleja de golpe de la última lectura válida reciente (más que el salto máximo del
 * tipo de medición) se guarda como muestra inválida con la marca "spike": no entra en alarmas,
 * máximos, promedios ni informes. Si la lectura siguiente confirma el nuevo nivel (queda cerca del
 * salto), se acepta como un cambio real; así un aumento verdadero solo se atrasa una muestra.
 */
export const SPIKE_FLAG = "spike";
/** Salto máximo aceptado entre una lectura y la última válida, por tipo de medición. */
export const SPIKE_MAX_JUMP: Record<string, number> = {
  temperature: 25,
  ambient_temperature: 20,
  humidity: 30,
};
/** Solo se compara contra lecturas de los últimos 15 minutos; sin referencia, se acepta. */
export const SPIKE_REFERENCE_WINDOW_MS = 15 * 60_000;

export type SpikeHistoryEntry = {
  recordedAt: Date;
  /** Valor de la lectura; en una lectura marcada como salto, el valor que traía (null si no se conoce). */
  value: number | null;
  good: boolean;
  spike: boolean;
};

export function isIsolatedSpike(metric: string, value: number, recordedAt: Date, history: SpikeHistoryEntry[]) {
  const limit = SPIKE_MAX_JUMP[metric];
  if (limit === undefined || !Number.isFinite(value)) return false;
  const time = recordedAt.getTime();
  const recent = history
    .filter((entry) => entry.recordedAt.getTime() < time && time - entry.recordedAt.getTime() <= SPIKE_REFERENCE_WINDOW_MS)
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
  const reference = recent.find((entry) => entry.good && entry.value !== null);
  if (!reference || Math.abs(value - reference.value!) <= limit) return false;
  // La lectura anterior fue un salto y esta se mantiene cerca de él: el cambio es real.
  const previous = recent[0];
  if (previous?.spike && (previous.value === null || Math.abs(value - previous.value) <= limit)) return false;
  return true;
}

/** Lecturas recientes de los canales, agrupadas por canal (el valor de un salto se recalcula desde el dato crudo). */
export async function recentSpikeHistory(
  db: Cam5Database,
  channelIds: string[],
  before: Date,
  valueOfRaw: (channelId: string, rawValue: number) => number | null,
) {
  const byChannel = new Map<string, SpikeHistoryEntry[]>();
  if (!channelIds.length) return byChannel;
  const rows = await db.select({
    channelId: readings.channelId,
    recordedAt: readings.recordedAt,
    rawValue: readings.rawValue,
    value: readings.value,
    quality: readings.quality,
    qualityFlags: readings.qualityFlags,
  }).from(readings)
    .where(and(
      inArray(readings.channelId, channelIds),
      gte(readings.recordedAt, new Date(before.getTime() - SPIKE_REFERENCE_WINDOW_MS)),
      lt(readings.recordedAt, before),
    ))
    .orderBy(desc(readings.recordedAt))
    .limit(channelIds.length * 40);
  for (const row of rows) {
    const spike = Array.isArray(row.qualityFlags) && row.qualityFlags.includes(SPIKE_FLAG);
    const value = row.value !== null ? Number(row.value) : spike && row.rawValue !== null ? valueOfRaw(row.channelId, row.rawValue) : null;
    const list = byChannel.get(row.channelId) ?? [];
    list.push({ recordedAt: row.recordedAt, value, good: row.quality === "good", spike });
    byChannel.set(row.channelId, list);
  }
  return byChannel;
}
