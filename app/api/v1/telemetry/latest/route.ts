import type { NextRequest } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import {
  alarmRules,
  assets,
  channels,
  devices,
  gateways,
  latestReadings,
  measurementQuantities,
  physicalInputs,
  readingProfiles,
  registerDefinitions,
  userAssetScopes,
  userChannelPreferences,
} from "../../../../../db/schema";
import { apiErrorResponse, ApiError, requireApiSession } from "../../_lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { db, user } = await requireApiSession(request, "condition.read");
    const requestedPointId = request.nextUrl.searchParams.get("pointId");
    const scopes = await db.select({ assetId: userAssetScopes.assetId }).from(userAssetScopes).where(eq(userAssetScopes.userId, user.id));
    const allowedAssetIds = scopes.map((scope) => scope.assetId);
    if (requestedPointId && allowedAssetIds.length && !allowedAssetIds.includes(requestedPointId)) throw new ApiError(403, "No tienes acceso al punto de medición indicado.");
    const scopeFilter = allowedAssetIds.length ? inArray(assets.id, allowedAssetIds) : undefined;
    const [point] = requestedPointId
      ? await db.select().from(assets).where(and(eq(assets.id, requestedPointId), eq(assets.siteId, user.siteId), eq(assets.active, true))).limit(1)
      : await db.select().from(assets).where(and(eq(assets.siteId, user.siteId), eq(assets.active, true), scopeFilter)).orderBy(assets.code).limit(1);
    if (!point) throw new ApiError(404, "No existe un punto de medición accesible en el sitio activo.");

    const [device] = await db.select({
      id: devices.id,
      code: devices.code,
      name: devices.name,
      state: devices.state,
      protocol: devices.protocol,
      lastReadAt: devices.lastReadAt,
      gatewayId: gateways.id,
      gatewayCode: gateways.code,
      gatewayName: gateways.name,
      gatewayState: gateways.state,
      gatewayLastSeenAt: gateways.lastSeenAt,
      staleAfterSeconds: readingProfiles.staleAfterSeconds,
    }).from(devices)
      .innerJoin(gateways, eq(gateways.id, devices.gatewayId))
      .leftJoin(readingProfiles, eq(readingProfiles.id, devices.readingProfileId))
      .where(and(eq(devices.assetId, point.id), eq(devices.active, true), eq(gateways.active, true)))
      .orderBy(devices.code)
      .limit(1);

    const rows = await db.select({
      id: channels.id,
      code: channels.code,
      name: channels.name,
      zone: channels.zone,
      metric: channels.metric,
      metricName: measurementQuantities.name,
      role: channels.role,
      deviceId: channels.deviceId,
      devicePosition: devices.position,
      decimals: measurementQuantities.decimals,
      unit: channels.unit,
      enabled: channels.enabled,
      displayOrder: channels.displayOrder,
      register: registerDefinitions.nativeRegister,
      humanReference: registerDefinitions.humanReference,
      physicalInputId: physicalInputs.id,
      inputCode: physicalInputs.code,
      inputKind: physicalInputs.kind,
      inputPort: physicalInputs.portNumber,
      inputAssignment: physicalInputs.assignment,
      rawValue: latestReadings.rawValue,
      value: latestReadings.value,
      quality: latestReadings.quality,
      qualityFlags: latestReadings.qualityFlags,
      recordedAt: latestReadings.recordedAt,
      receivedAt: latestReadings.receivedAt,
      sequence: latestReadings.sequence,
      warningThreshold: alarmRules.warningThreshold,
      criticalThreshold: alarmRules.criticalThreshold,
      visiblePreference: userChannelPreferences.visible,
    }).from(channels)
      .innerJoin(registerDefinitions, eq(registerDefinitions.id, channels.registerDefinitionId))
      .leftJoin(measurementQuantities, eq(measurementQuantities.key, channels.metric))
      .innerJoin(devices, eq(devices.id, channels.deviceId))
      .leftJoin(physicalInputs, eq(physicalInputs.id, channels.physicalInputId))
      .leftJoin(latestReadings, eq(latestReadings.channelId, channels.id))
      .leftJoin(alarmRules, and(eq(alarmRules.channelId, channels.id), eq(alarmRules.enabled, true)))
      .leftJoin(userChannelPreferences, and(eq(userChannelPreferences.channelId, channels.id), eq(userChannelPreferences.userId, user.id)))
      .where(eq(channels.assetId, point.id))
      .orderBy(channels.displayOrder);

    const inputs = device
      ? await db.select({ id: physicalInputs.id, enabled: physicalInputs.enabled })
        .from(physicalInputs)
        .where(eq(physicalInputs.deviceId, device.id))
      : [];
    const assignedInputIds = new Set(rows.map((row) => row.physicalInputId).filter((id): id is string => id !== null));

    const now = new Date();
    const staleAfterSeconds = device?.staleAfterSeconds ?? 180;
    return Response.json({
      serverTime: now.toISOString(),
      point: { id: point.id, code: point.code, name: point.name, area: point.area, nominalVoltageKv: point.nominalVoltageKv === null ? null : Number(point.nominalVoltageKv), state: point.state },
      gateway: device ? { id: device.gatewayId, code: device.gatewayCode, name: device.gatewayName, state: device.gatewayState, lastSeenAt: device.gatewayLastSeenAt?.toISOString() ?? null } : null,
      device: device ? { id: device.id, code: device.code, name: device.name, state: device.state, protocol: device.protocol, lastReadAt: device.lastReadAt?.toISOString() ?? null } : null,
      inputSummary: { total: inputs.length, enabled: inputs.filter((input) => input.enabled).length, assigned: assignedInputIds.size },
      staleAfterSeconds,
      items: rows.map((row) => {
        const { visiblePreference, ...channel } = row;
        const numericValue = row.value === null ? null : Number(row.value);
        const stale = !row.recordedAt || now.getTime() - row.recordedAt.getTime() > staleAfterSeconds * 1000;
        const quality = !row.enabled ? "disabled" : stale && row.quality === "good" ? "stale" : row.quality;
        const severity = numericValue === null || quality === "bad" || quality === "disabled"
          ? "normal"
          : row.criticalThreshold !== null && numericValue >= Number(row.criticalThreshold)
            ? "critical"
            : row.warningThreshold !== null && numericValue >= Number(row.warningThreshold)
              ? "warning"
              : "normal";
        return {
          ...channel,
          visible: row.enabled && (visiblePreference ?? true),
          value: numericValue,
          quality: quality ?? (row.enabled ? "stale" : "disabled"),
          qualityFlags: row.qualityFlags ?? [],
          severity,
          recordedAt: row.recordedAt?.toISOString() ?? null,
          receivedAt: row.receivedAt?.toISOString() ?? null,
          warningThreshold: row.warningThreshold === null ? null : Number(row.warningThreshold),
          criticalThreshold: row.criticalThreshold === null ? null : Number(row.criticalThreshold),
        };
      }),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
