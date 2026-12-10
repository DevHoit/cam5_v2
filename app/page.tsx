"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccountView } from "./account-view";
import { Cam5CommissioningView } from "./cam5-engineering";
import { DiagnosticsView as DatabaseDiagnosticsView } from "./diagnostics-view";
import { GatewayProvisioningView } from "./gateway-provisioning-view";
import { Pagination, useClientPagination } from "./pagination";
import { HistoryView } from "./history-view";
import { NotificationsView as DatabaseNotificationsView } from "./notifications-view";
import { ReportsView as DatabaseReportsView } from "./reports-view";
import { SiteReportsView } from "./site-reports-view";
import { SettingsView as DatabaseSettingsView } from "./settings-view";
import { PointDetailView } from "./point-detail-view";
import { ClientOverviewView, SiteOverviewView } from "./site-overview-view";
import { TrendsView } from "./trends-view";
import {
  IconActivity as Activity,
  IconAdjustmentsHorizontal as AdjustmentsHorizontal,
  IconAlertTriangle as AlertTriangle,
  IconBellRinging as BellRing,
  IconBolt as Zap,
  IconBuilding as Building2,
  IconBuildingFactory2 as Factory,
  IconChevronDown as ChevronDown,
  IconChevronRight as ChevronRight,
  IconCircleCheck as CheckCircle2,
  IconCircuitCell as CircuitBoard,
  IconClock as Clock3,
  IconDatabase as Database,
  IconDeviceFloppy as Save,
  IconDownload as Download,
  IconDroplet as Droplets,
  IconEye as Eye,
  IconEyeOff as EyeOff,
  IconFileReport as FileReport,
  IconHierarchy3 as Hierarchy,
  IconKey as Key,
  IconLayoutDashboard as LayoutDashboard,
  IconLayoutGrid as LayoutGrid,
  IconMail as Mail,
  IconMapPin as MapPin,
  IconMenu2 as Menu,
  IconLogout as LogOut,
  IconMoon as Moon,
  IconSun as Sun,
  IconPencil as Pencil,
  IconPlugConnected as PlugConnected,
  IconPlus as Plus,
  IconRefresh as Refresh,
  IconSearch as Search,
  IconServer as Server,
  IconSettings as Settings,
  IconShieldCheck as ShieldCheck,
  IconTemperature as Thermometer,
  IconTrash as Trash,
  IconUpload as Upload,
  IconTrendingUp as TrendingUp,
  IconUserPlus as UserPlus,
  IconUsers as Users,
  IconWifi as Wifi,
  IconX as X,
} from "@tabler/icons-react";
import { pollWhileVisible } from "./poll-while-visible";

type View = "client" | "site" | "overview" | "cabinet" | "diagnostics" | "commissioning" | "trends" | "alarms" | "history" | "assets" | "reports" | "settings" | "provisioning" | "users" | "notifications" | "account";
type Severity = "critical" | "warning" | "info";
type SensorState = "normal" | "warning" | "critical";
type UserRole = "Administrador" | "Ingeniero" | "Operador" | "Solo lectura";
type AlarmWorkflowStatus = "open" | "acknowledged" | "resolved" | "closed";
type PortalAlarm = {
  id: string;
  code: string;
  kind: "threshold" | "communication" | "data_quality";
  severity: "normal" | "warning" | "critical";
  status: AlarmWorkflowStatus;
  title: string;
  detail: string | null;
  triggerValue: number | null;
  thresholdValue: number | null;
  openedAt: string;
  lastObservedAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  occurrenceCount: number;
  assignedToId: string | null;
  assignedToName: string | null;
  assetId: string;
  assetCode: string;
  assetName: string;
  channelId: string | null;
  channelCode: string | null;
  channelName: string | null;
  unit: string | null;
};
type PortalAlarmEvent = { id: number; type: string; note: string | null; payload: Record<string, unknown>; createdAt: string; actorId: string | null; actorName: string };
type AlarmRuleRecord = {
  id: string;
  channelId: string;
  channelCode: string;
  channelName: string;
  zone: string | null;
  unit: string;
  assetId: string;
  assetCode: string;
  enabled: boolean;
  warningThreshold: number;
  criticalThreshold: number;
  hysteresis: number;
  activationSamples: number;
  recoverySamples: number;
  staleAfterSeconds: number;
  currentSeverity: "normal" | "warning" | "critical" | null;
  breachCount: number | null;
  recoveryCount: number | null;
  lastValue: number | null;
  lastQuality: string | null;
  lastEvaluatedAt: string | null;
};
type TrendWindow = { from: string; to: string };
type PortalSiteScope = { id: string; code: string; name: string; clientId: string; clientCode: string; clientName: string; roleKey: "administrator" | "engineer" | "operator" | "viewer"; roleName: UserRole };
type PortalSessionUser = {
  id: string;
  email: string;
  displayName: string;
  roleKey: "administrator" | "engineer" | "operator" | "viewer";
  roleName: UserRole;
  mustChangePassword: boolean;
  clientId: string;
  clientCode: string;
  clientName: string;
  clientLogoUpdatedAt?: string | null;
  /** El cliente activo está suspendido; solo el personal de HOIT llega a verlo. */
  clientSuspended?: boolean;
  /** Personal de HOIT: puede suspender y reactivar clientes. */
  platformStaff?: boolean;
  siteId: string;
  siteCode: string;
  siteName: string;
  sites: PortalSiteScope[];
  permissions: string[];
};
type PortalHierarchy = {
  active: { clientId: string; clientCode: string; clientName: string; siteId: string; siteCode: string; siteName: string };
  clients: Array<{ id: string; code: string; name: string; legalName: string | null; taxId: string | null; contactEmail: string | null; active: boolean; logoUpdatedAt: string | null; suspendedAt: string | null; suspendedReason: string | null; userLicenseLimit?: number | null; partnerName?: string | null; partnerLicenseLimit?: number | null; roleKey: PortalSessionUser["roleKey"]; roleName: UserRole }>;
  sites: Array<PortalSiteScope & { description: string | null; timezone: string; active: boolean; pointCount: number; gatewayCount: number; controllerCount: number }>;
  points: Array<{ id: string; siteId: string; code: string; name: string; area: string | null; type: string; nominalVoltageKv: number | null; state: "normal" | "warning" | "critical" | "offline" | "maintenance"; active: boolean }>;
  gateways: Array<{ id: string; siteId: string; code: string; name: string; serialNumber: string | null; softwareVersion: string | null; state: "pending" | "online" | "degraded" | "offline"; active: boolean; lastSeenAt: string | null; ipAddress: string | null }>;
  controllers: Array<{ id: string; pointId: string; gatewayId: string; code: string; name: string; model: string; serialNumber: string | null; state: string; active: boolean; protocol: string; position: string | null; externalId: string | null; host: string; port: number; unitId: number; lastReadAt: string | null }>;
  pointTypes?: Array<{ key: string; name: string; system: string }>;
};
type PortalLiveTelemetry = {
  serverTime: string;
  point: { id: string; code: string; name: string; area: string | null; nominalVoltageKv: number | null; state: PortalHierarchy["points"][number]["state"] };
  gateway: { id: string; code: string; name: string; state: PortalHierarchy["gateways"][number]["state"]; lastSeenAt: string | null } | null;
  device: { id: string; code: string; name: string; state: string; protocol: string; lastReadAt: string | null } | null;
  inputSummary: { total: number; enabled: number; assigned: number };
  staleAfterSeconds: number;
  items: Array<{
    id: string;
    code: string;
    name: string;
    zone: string | null;
    metric: string;
    metricName: string | null;
    decimals: number | null;
    unit: string;
    enabled: boolean;
    visible: boolean;
    displayOrder: number;
    register: number | null;
    humanReference: string;
    physicalInputId: string | null;
    inputCode: string | null;
    inputKind: string | null;
    inputPort: number | null;
    inputAssignment: string | null;
    rawValue: number | null;
    value: number | null;
    quality: "good" | "stale" | "bad" | "disabled";
    qualityFlags: string[];
    recordedAt: string | null;
    receivedAt: string | null;
    sequence: number | null;
    warningThreshold: number | null;
    criticalThreshold: number | null;
    severity: SensorState;
  }>;
};
type PortalSensor = {
  channelId: string;
  id: string;
  sourceId: string;
  label: string;
  zone: string;
  value: string;
  numericValue: number | null;
  unit: string;
  type: string;
  metric: "temperature" | "ambient" | "humidity" | "pd" | "sd" | "other";
  state: SensorState;
  trend: string;
  threshold: string;
  warning: number | null;
  critical: number | null;
  nativeRegister: number | null;
  register: string;
  quality: string;
  enabled: boolean;
  visible: boolean;
  displayOrder: number;
  recordedAt: string | null;
};
type PortalTelemetryState = { status: "loading" | "ready" | "error"; data: PortalLiveTelemetry | null };
type PaginationMeta = { page: number; pageSize: number; total: number; totalPages: number };
type NoticeTone = "success" | "info" | "warning";
type SystemMode = "normal" | "loading" | "waiting" | "stale" | "offline" | "error";
type ConfirmRequest = { title: string; detail: string; confirmLabel: string; tone?: "default" | "danger"; onConfirm: () => void };
type LoginNotice = { title: string; message: string; tone: "success" | "warning" };

const FeedbackContext = createContext<(message: string, tone?: NoticeTone) => void>(() => undefined);
const useFeedback = () => useContext(FeedbackContext);
const ConfirmContext = createContext<(request: ConfirmRequest) => void>(() => undefined);
const useConfirm = () => useContext(ConfirmContext);
const RoleContext = createContext<UserRole>("Administrador");
const useActiveRole = () => useContext(RoleContext);
const TelemetryContext = createContext<PortalTelemetryState>({ status: "loading", data: null });

class PortalRequestError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "PortalRequestError";
  }
}

// Solicitudes a la API que dependen de la sesión. Las de acceso (login, recuperación, cambio de clave
// obligatorio) responden 401 por credenciales incorrectas y no significan que la sesión venció.
function isSessionBoundRequest(input: RequestInfo | URL) {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/v1/")) return false;
  return !/^\/api\/v1\/auth\/(login|logout|password-reset|change-required-password)/.test(url.pathname);
}

async function portalRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new PortalRequestError(payload?.error || "No fue posible completar la solicitud.", response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function formatDateTime(value?: string | null) {
  if (!value) return "Sin acceso";
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

/** Tiempo transcurrido legible: "12 s", "5 min", "3 h", "9 días". */
function humanAge(totalSeconds: number) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3_600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 172_800) return `${Math.round(seconds / 3_600)} h`;
  return `${Math.round(seconds / 86_400)} días`;
}

function formatRelativeTime(value: string) {
  return `Hace ${humanAge((Date.now() - new Date(value).getTime()) / 1000)}`;
}

function formatDurationSeconds(totalSeconds: number) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) return `${seconds} s`;
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 48) return `${Math.round(totalMinutes / 1440)} días`;
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}

function alarmValue(alarm: PortalAlarm) {
  if (alarm.triggerValue === null) return "—";
  if (alarm.kind === "communication") return formatDurationSeconds(alarm.triggerValue);
  return `${Number(alarm.triggerValue.toFixed(1))} ${alarm.unit || ""}`.trim();
}

function telemetryAge(recordedAt: string | null) {
  if (!recordedAt) return "Sin lecturas recibidas";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(recordedAt).getTime()) / 1000));
  return `Actualizado hace ${humanAge(seconds)}`;
}

function formatTelemetryValue(value: number | null, unit: string, decimals?: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  if (decimals !== null && decimals !== undefined) return value.toFixed(decimals);
  return unit === "°C" || unit === "%RH" ? value.toFixed(1) : Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function useSensorData(override?: PortalTelemetryState) {
  const context = useContext(TelemetryContext);
  const telemetry = override ?? context;
  return (telemetry.data?.items ?? []).map<PortalSensor>((live) => {
    const presentation = live.metric === "temperature" ? { type: "Temperatura", metric: "temperature" as const }
      : live.metric === "ambient_temperature" ? { type: "Temperatura ambiente", metric: "ambient" as const }
        : live.metric === "humidity" ? { type: "Humedad", metric: "humidity" as const }
          : live.metric === "partial_discharge" ? { type: "Descarga parcial", metric: "pd" as const }
            : live.metric === "surface_discharge" ? { type: "Descarga superficial", metric: "sd" as const }
              // Tendencias α/β/φ del CAM5: van con las descargas de su tipo (código PD…/SD…).
              : (live.metric === "alpha" || live.metric === "beta" || live.metric === "phi") && /^(PD|SD)\d/.test(live.code)
                // El tipo es el de la descarga: α/β/φ ya van en el nombre y así la zona del mapa no repite variantes.
                ? { type: live.code.startsWith("PD") ? "Descarga parcial" : "Descarga superficial", metric: live.code.startsWith("PD") ? "pd" as const : "sd" as const }
                : { type: live.metricName ?? "Medición", metric: "other" as const };
    const activeThreshold = live.severity === "critical" ? live.criticalThreshold : live.warningThreshold;
    const quality = !live.enabled
      ? "Deshabilitado"
      : live.quality === "good"
        ? "Válida"
        : live.quality === "stale"
          ? "Atrasada"
          : live.quality === "bad"
            ? "Inválida"
            : telemetry.status === "loading"
              ? "Esperando datos"
              : "Sin comunicación";
    return {
      channelId: live.id,
      id: live.code,
      sourceId: live.inputCode ?? "Sin entrada",
      label: live.name,
      zone: live.zone ?? live.inputAssignment ?? "Sin asignar",
      value: formatTelemetryValue(live.value, live.unit, live.decimals),
      numericValue: live.value,
      unit: live.unit,
      ...presentation,
      enabled: live.enabled,
      visible: live.visible,
      warning: live.warningThreshold,
      critical: live.criticalThreshold,
      state: live.severity,
      threshold: activeThreshold === null ? "Sin alarma" : `${activeThreshold} ${live.unit}`,
      quality,
      trend: telemetryAge(live.recordedAt),
      nativeRegister: live.register,
      register: live.humanReference,
      displayOrder: live.displayOrder,
      recordedAt: live.recordedAt,
    };
  });
}

// Tema claro u oscuro: lo fija el script de layout.tsx antes de pintar y el botón de la barra lateral.
function readTheme(): "light" | "dark" { return document.documentElement.dataset.theme === "dark" ? "dark" : "light"; }
function subscribeTheme(callback: () => void) {
  window.addEventListener("hoit-theme", callback);
  return () => window.removeEventListener("hoit-theme", callback);
}

// Vistas de un punto de medición: se recorren con las pestañas del encabezado del punto.
const pointViews: View[] = ["overview", "cabinet", "trends", "diagnostics", "commissioning", "settings"];
const pointTabs: Array<{ id: View; label: string }> = [
  { id: "overview", label: "Resumen" },
  { id: "cabinet", label: "Mapa de la celda" },
  { id: "trends", label: "Tendencias" },
  { id: "diagnostics", label: "Comunicación" },
  { id: "commissioning", label: "Puesta en marcha" },
  { id: "settings", label: "Configuración" },
];

const navGroups = [
  {
    label: "Supervisión",
    items: [
      { id: "client" as View, label: "Vista del cliente", description: "Todos los sitios del cliente en una pantalla", icon: Building2 },
      { id: "site" as View, label: "Vista del sitio", description: "Todos los puntos de medición", icon: LayoutGrid },
      { id: "overview" as View, label: "Puntos de medición", description: "Resumen, mapa, tendencias y comunicación de cada punto", icon: LayoutDashboard },
      { id: "alarms" as View, label: "Alertas", description: "Triage y seguimiento", icon: BellRing },
      { id: "history" as View, label: "Histórico", description: "Mediciones y trazabilidad", icon: Database },
      { id: "reports" as View, label: "Reportes", description: "Informes y programación", icon: FileReport },
    ],
  },
  {
    label: "Administración",
    items: [
      { id: "assets" as View, label: "Estructura", description: "Clientes, sitios y medición", icon: Factory },
      { id: "provisioning" as View, label: "Gateways", description: "Credenciales, versiones y conexión", icon: Key },
      { id: "users" as View, label: "Usuarios", description: "Acceso, permisos y licencias", icon: Users },
      { id: "notifications" as View, label: "Notificaciones", description: "Canales y escalamiento", icon: Mail },
    ],
  },
];

const viewTitles: Record<View, { title: string; description: string }> = {
  client: { title: "Vista del cliente", description: "La operación de todos los sitios del cliente: estado de cada sitio, lo que requiere atención y cada punto con su sitio." },
  site: { title: "Vista del sitio", description: "Todos los puntos de medición del sitio, lo más grave primero. Entra a uno para ver el detalle." },
  overview: { title: "Resumen del punto", description: "Condición de los activos críticos en tiempo real." },
  cabinet: { title: "Mapa de condición", description: "Ubicación, lectura y estado de cada canal instrumentado." },
  diagnostics: { title: "Diagnóstico de comunicación", description: "Comprobación de la cadena Controlador → Gateway → HoitLive Core." },
  commissioning: { title: "Puesta en marcha CAM-5", description: "Identidad, entradas, registros, alarmas y controles previos a la conexión productiva." },
  trends: { title: "Tendencias", description: "Evolución térmica, descarga parcial y humedad ambiental." },
  alarms: { title: "Alertas", description: "Triage operativo, reconocimiento y trazabilidad de eventos." },
  history: { title: "Histórico", description: "Mediciones, alarmas y cambios administrativos en una sola trazabilidad." },
  assets: { title: "Estructura operacional", description: "Clientes, sitios, puntos de medición, gateways y controladores asociados." },
  reports: { title: "Reportes", description: "Informes de condición, eventos y cumplimiento para operación y confiabilidad." },
  settings: { title: "Configuración", description: "Parámetros del activo, canales de adquisición y comunicaciones." },
  provisioning: { title: "Gateways", description: "Credenciales seguras, configuración inicial y verificación de conexión." },
  users: { title: "Usuarios", description: "Control de acceso y permisos para la operación técnica." },
  notifications: { title: "Notificaciones", description: "Canales de entrega, reglas de escalamiento y trazabilidad." },
  account: { title: "Mi cuenta", description: "Perfil personal, credenciales y sesiones activas del portal." },
};

function StatusPill({ state, children }: { state: SensorState | Severity | "online" | "offline" | "loading" | "waiting" | "stale" | "error"; children: React.ReactNode }) {
  return <span className={`status-pill status-${state}`}><span className="status-dot" />{children}</span>;
}

function TableEmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="table-empty-state"><Search size={21} /><div><strong>{title}</strong><p>{detail}</p></div></div>;
}

function PermissionState({ area }: { area: string }) {
  return <section className="panel permission-state"><span><ShieldCheck size={26} /></span><div><span className="eyebrow">Acceso restringido</span><h2>Tu rol no puede administrar {area}</h2><p>Puedes consultar los módulos de supervisión. Un administrador debe realizar cambios en esta sección.</p></div></section>;
}

function sensorGroupState(items: PortalSensor[]): SensorState {
  const enabled = items.filter((item) => item.enabled);
  if (enabled.some((item) => item.state === "critical")) return "critical";
  if (enabled.some((item) => item.state === "warning")) return "warning";
  return "normal";
}

function sensorStateText(items: PortalSensor[]) {
  const enabled = items.filter((item) => item.enabled);
  if (!enabled.length) return "Sin canales habilitados";
  const critical = enabled.filter((item) => item.state === "critical").length;
  const warning = enabled.filter((item) => item.state === "warning").length;
  if (critical || warning) return [critical ? `${critical} crítico${critical === 1 ? "" : "s"}` : "", warning ? `${warning} advertencia${warning === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
  return "Condición normal";
}

function SensorMarker({ sensor, selectedId, onSelect }: { sensor: PortalSensor; selectedId?: string; onSelect?: (id: string) => void }) {
  const unavailable = sensor.enabled && sensor.quality !== "Válida";
  const stateLabel = !sensor.enabled ? "No configurado" : unavailable ? sensor.quality : sensor.state === "critical" ? "Crítico" : sensor.state === "warning" ? "Advertencia" : "Normal";
  return (
    <button
      type="button"
      className={`sensor-marker ${!sensor.enabled ? "marker-disabled" : unavailable ? "marker-stale" : `marker-${sensor.state}`} ${selectedId === sensor.id ? "selected" : ""}`}
      aria-label={`${sensor.id}, ${sensor.label}: ${sensor.value} ${sensor.unit}, ${stateLabel}${unavailable ? `, ${sensor.trend.toLowerCase()}` : ""}`}
      title={`${sensor.label} · ${stateLabel}`}
      aria-pressed={selectedId === sensor.id}
      disabled={!sensor.enabled}
      onClick={() => onSelect?.(sensor.id)}
    >
      <span className="sensor-marker-top"><span className="sensor-marker-id">{sensor.id}</span><span className="sensor-marker-state"><i />{stateLabel}</span></span>
      <strong className="sensor-marker-value">{sensor.value}<small>{sensor.unit}</small></strong>
      <span className="sensor-marker-label">{sensor.label}</span>
    </button>
  );
}

type ChannelVisibilityDialogProps = { open: boolean; assetId: string; sensors: PortalSensor[]; onClose: () => void; onSaved: () => void };

function ChannelVisibilityDialog(props: ChannelVisibilityDialogProps) {
  if (!props.open) return null;
  // Se monta de nuevo al abrir o al cambiar de punto: la selección se toma al abrir y
  // las recargas de telemetría no sobrescriben los cambios pendientes.
  return <ChannelVisibilityDialogContent key={props.assetId} {...props} />;
}

function ChannelVisibilityDialogContent({ assetId, sensors, onClose, onSaved }: ChannelVisibilityDialogProps) {
  const notify = useFeedback();
  const monitored = sensors.filter((sensor) => sensor.enabled).sort((left, right) => left.displayOrder - right.displayOrder);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(monitored.filter((sensor) => sensor.visible).map((sensor) => sensor.channelId)));
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const [saving, setSaving] = useState(false);

  const groups = [...new Set(monitored.map((sensor) => sensor.zone))];
  const visibleRows = monitored.filter((sensor) => {
    const matchesQuery = !query.trim() || `${sensor.id} ${sensor.label} ${sensor.zone} ${sensor.type}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesQuery && (group === "all" || sensor.zone === group);
  });
  const applyPreset = (preset: "all" | "temperature" | "discharge" | "environment") => {
    const matches = monitored.filter((sensor) => preset === "all"
      || preset === "temperature" && (sensor.metric === "temperature" || sensor.metric === "ambient")
      || preset === "discharge" && (sensor.metric === "pd" || sensor.metric === "sd")
      || preset === "environment" && (sensor.metric === "ambient" || sensor.metric === "humidity"));
    setSelected(new Set(matches.map((sensor) => sensor.channelId)));
  };
  const toggle = (channelId: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(channelId)) next.delete(channelId); else next.add(channelId);
    return next;
  });
  const save = async () => {
    setSaving(true);
    try {
      await portalRequest("/api/v1/channel-preferences", { method: "PATCH", body: JSON.stringify({ assetId, visibleChannelIds: monitored.filter((sensor) => selected.has(sensor.channelId)).map((sensor) => sensor.channelId) }) });
      notify(`Vista actualizada: ${selected.size} canal${selected.size === 1 ? "" : "es"} visible${selected.size === 1 ? "" : "s"}.`);
      onSaved();
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : "No fue posible guardar la selección.", "warning");
    } finally {
      setSaving(false);
    }
  };

  return <div className="channel-visibility-backdrop" role="presentation" onMouseDown={onClose}>
    <section className="channel-visibility-sheet" role="dialog" aria-modal="true" aria-labelledby="channel-visibility-title" onMouseDown={(event) => event.stopPropagation()}>
      <header><span className="visibility-heading-icon"><AdjustmentsHorizontal size={21} /></span><div><span className="eyebrow">Vista personal</span><h2 id="channel-visibility-title">Personalizar canales</h2><p>Elige qué variables aparecen en Resumen y Mapa de condición. Las alarmas y el histórico no cambian.</p></div><button className="visibility-close" onClick={onClose} aria-label="Cerrar"><X size={19} /></button></header>
      <div className="visibility-summary"><span><Eye size={17} /><strong>{selected.size}</strong> visibles</span><span><Activity size={17} /><strong>{monitored.length}</strong> monitoreados</span><span><EyeOff size={17} /><strong>{Math.max(0, monitored.length - selected.size)}</strong> ocultos</span></div>
      <div className="visibility-presets"><span>Mostrar sólo</span><button onClick={() => applyPreset("all")}>Todos</button><button onClick={() => applyPreset("temperature")}>Temperaturas</button><button onClick={() => applyPreset("discharge")}>Descargas</button><button onClick={() => applyPreset("environment")}>Ambiente</button></div>
      <div className="visibility-filters"><label className="search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar canal o variable…" autoFocus /></label><label className="status-filter"><span>Zona</span><select value={group} onChange={(event) => setGroup(event.target.value)}><option value="all">Todas</option>{groups.map((zone) => <option key={zone} value={zone}>{zone}</option>)}</select></label></div>
      <div className="visibility-list">
        {visibleRows.map((sensor) => <label className={`visibility-channel ${selected.has(sensor.channelId) ? "selected" : ""}`} key={sensor.channelId}><input type="checkbox" checked={selected.has(sensor.channelId)} onChange={() => toggle(sensor.channelId)} /><span className={`sensor-code sensor-${sensor.state}`}>{sensor.id}</span><span><strong>{sensor.label}</strong><small>{sensor.zone} · {sensor.type}</small></span><span className="visibility-reading">{sensor.value}<small>{sensor.unit}</small></span></label>)}
        {!visibleRows.length && <div className="visibility-empty"><Search size={20} /><strong>No encontramos canales</strong><span>Cambia la búsqueda o la zona seleccionada.</span></div>}
      </div>
      <footer><div><ShieldCheck size={16} /><span>Esta preferencia es sólo tuya y queda guardada en el portal.</span></div><button className="secondary-button" onClick={onClose} disabled={saving}>Cancelar</button><button className="primary-button" onClick={() => void save()} disabled={saving}>{saving ? <><Refresh className="spin" size={16} /> Guardando…</> : <><Save size={16} /> Aplicar selección</>}</button></footer>
    </section>
  </div>;
}

function CabinetDiagram({ selectedId, onSelect }: { selectedId?: string; onSelect?: (id: string) => void }) {
  const telemetryState = useContext(TelemetryContext);
  const telemetry = telemetryState.data;
  const sensors = useSensorData().filter((sensor) => sensor.enabled && sensor.visible);
  const gatewayOnline = telemetry?.gateway?.state === "online";
  const zones = [...new Set(sensors.map((sensor) => sensor.zone))];
  if (!telemetry && telemetryState.status !== "ready") return (
    <div className={`condition-map condition-map-${telemetryState.status}`} aria-live="polite" aria-busy={telemetryState.status === "loading"}>
      <div className="condition-map-header"><span className="map-asset-icon"><CircuitBoard size={20} /></span><div><strong>MAPA DE CONDICIÓN</strong><small>La condición aún no ha sido verificada</small></div><b>{telemetryState.status === "loading" ? "SINCRONIZANDO" : "NO DISPONIBLE"}</b></div>
      <div className="telemetry-state-panel compact"><span><Refresh className={telemetryState.status === "loading" ? "spin" : ""} size={24} /></span><div><strong>{telemetryState.status === "loading" ? "Cargando mapa de condición" : "No fue posible cargar la telemetría"}</strong><p>{telemetryState.status === "loading" ? "Consultando el gateway, el controlador CAM-5 y sus canales. El estado se mostrará cuando la verificación termine." : "No se declara el equipo como desconectado porque el portal no pudo comprobar su estado. Usa Reintentar para realizar una nueva consulta."}</p></div></div>
    </div>
  );
  return (
    <div className="condition-map" aria-label={`Mapa de condición de ${telemetry?.point.code ?? "punto de medición"}`}>

      <div className="condition-map-zones">
        {zones.map((zone, index) => {
          const zoneSensors = sensors.filter((sensor) => sensor.zone === zone).sort((left, right) => left.displayOrder - right.displayOrder);
          const state = sensorGroupState(zoneSensors);
          const variables = [...new Set(zoneSensors.map((sensor) => sensor.type))].join(" · ");
          return <section className={`equipment-zone zone-${state}`} key={zone}>
            <header className="zone-header"><span className="zone-index">{String(index + 1).padStart(2, "0")}</span><div><h3>{zone}</h3><p>{variables}</p></div><span className={`zone-status ${state}`}><i />{sensorStateText(zoneSensors)}</span></header>
            <div className="zone-channel-grid">{zoneSensors.map((sensor) => <SensorMarker key={sensor.id} sensor={sensor} selectedId={selectedId} onSelect={onSelect} />)}</div>
          </section>;
        })}
        {!zones.length && <div className="condition-map-empty"><Database size={24} /><strong>Sin canales asignados</strong><p>Habilita y asigna canales a una zona desde Configuración.</p></div>}
      </div>

      <div className="condition-map-footer"><span><Wifi size={15} /><span><strong>{telemetry?.device?.name ?? "Controlador no configurado"}</strong><small>{telemetry?.device?.protocol.replaceAll("_", " ").toUpperCase() ?? "Sin protocolo"} · vía {telemetry?.gateway?.code ?? "sin gateway"} · {telemetryAge(telemetry?.device?.lastReadAt ?? null).toLowerCase()}</small></span></span><StatusPill state={gatewayOnline ? "online" : "offline"}>{gatewayOnline ? "En línea" : "Sin conexión"}</StatusPill></div>
    </div>
  );
}

function Overview({ onNavigate, onOpenTrend, onAcknowledge, activeAlarms, alarmSummary, point }: { onNavigate: (view: View) => void; onOpenTrend: (id: string) => void; onAcknowledge: (id: string) => void; activeAlarms: PortalAlarm[]; alarmSummary: { critical: number; warning: number }; point?: PortalHierarchy["points"][number] }) {
  const telemetryState = useContext(TelemetryContext);
  const telemetry = telemetryState.data;
  const sensors = useSensorData();
  const pointId = telemetry?.point.id ?? point?.id ?? "";
  const channelCodes = sensors.filter((sensor) => sensor.enabled).map((sensor) => sensor.id).join(",");
  const [series, setSeries] = useState<Record<string, number[]>>({});
  // Mini-gráficas de 24 h de cada canal a 5 min; la API compara hasta 4 canales por consulta, así que van en
  // lotes de 4. Se renuevan cada 5 minutos.
  useEffect(() => {
    if (!pointId || !channelCodes) return;
    let active = true;
    const codes = channelCodes.split(",");
    const batches = Array.from({ length: Math.ceil(codes.length / 4) }, (_, index) => codes.slice(index * 4, index * 4 + 4));
    const load = () => Promise.all(batches.map((batch) => portalRequest<{ series: Array<{ code: string; points: Array<{ value: number | null }> }> }>(`/api/v1/trends?assetId=${encodeURIComponent(pointId)}&channels=${encodeURIComponent(batch.join(","))}&resolution=300`)
      .then((result) => result.series)
      .catch(() => [])))
      .then((results) => { if (active) setSeries(Object.fromEntries(results.flat().map((item) => [item.code, item.points.map((entry) => entry.value).filter((value): value is number => value !== null)]))); });
    void load();
    const stop = pollWhileVisible(() => { void load(); }, 300_000);
    return () => { active = false; stop(); };
  }, [pointId, channelCodes]);
  if (!telemetry && telemetryState.status !== "ready") return <div className="operational-overview" aria-live="polite" aria-busy={telemetryState.status === "loading"}><section className={`panel telemetry-state-panel telemetry-state-${telemetryState.status}`}><span><Refresh className={telemetryState.status === "loading" ? "spin" : ""} size={26} /></span><div><span className="eyebrow">{point ? point.name : "Contexto operacional"}</span><h2>{telemetryState.status === "loading" ? "Cargando estado operativo" : "Estado operativo no disponible"}</h2><p>{telemetryState.status === "loading" ? "Estamos verificando el gateway, el controlador CAM-5, las lecturas vigentes y las alertas. No mostraremos indicadores hasta contar con una respuesta confiable." : "La consulta no pudo completarse. Esto no significa que el gateway esté desconectado; su estado permanece sin verificar hasta una nueva consulta."}</p><div className="telemetry-check-list"><span><Server size={16} /> Gateway <b>Verificando</b></span><span><CircuitBoard size={16} /> CAM-5 <b>Verificando</b></span><span><Database size={16} /> Canales <b>Verificando</b></span></div></div></section></div>;
  const activeSensors = sensors.filter((sensor) => sensor.enabled);
  const visibleSensors = activeSensors.filter((sensor) => sensor.visible);
  const readableSensors = activeSensors.filter((sensor) => sensor.numericValue !== null && sensor.recordedAt !== null);
  const freshSensors = readableSensors.filter((sensor) => sensor.quality === "Válida");
  const activeInputCount = telemetry?.inputSummary.assigned ?? new Set(activeSensors.map((sensor) => sensor.sourceId).filter((source) => source !== "Sin entrada")).size;
  const totalInputCount = telemetry?.inputSummary.total ?? 0;
  const riskRatio = (sensor: PortalSensor) => {
    const reference = sensor.critical ?? sensor.warning;
    return sensor.numericValue !== null && reference !== null && reference > 0 ? sensor.numericValue / reference : -1;
  };
  const sensorPriority = (sensor: PortalSensor) => sensor.quality !== "Válida" ? 3 : sensor.state === "critical" ? 4 : sensor.state === "warning" ? 2 : 1;
  const rankedSensors = [...visibleSensors].sort((left, right) => sensorPriority(right) - sensorPriority(left) || riskRatio(right) - riskRatio(left) || left.displayOrder - right.displayOrder);
  const severityRank: Record<PortalAlarm["severity"], number> = { critical: 3, warning: 2, normal: 1 };
  const rankedAlarms = [...activeAlarms].sort((left, right) => severityRank[right.severity] - severityRank[left.severity] || new Date(right.openedAt).getTime() - new Date(left.openedAt).getTime());
  const alarmTotal = alarmSummary.critical + alarmSummary.warning;
  const gatewayOnline = telemetry?.gateway?.state === "online";
  const pointRecord = telemetry?.point ?? point;
  const latestReadingAt = readableSensors.reduce<string | null>((latest, sensor) => !latest || new Date(sensor.recordedAt!).getTime() > new Date(latest).getTime() ? sensor.recordedAt : latest, null);

  const metricGroups: Array<{ key: string; title: string; metrics: PortalSensor["metric"][] }> = [
    { key: "temperature", title: "Temperatura", metrics: ["temperature", "ambient"] },
    { key: "humidity", title: "Humedad", metrics: ["humidity"] },
    { key: "partial-discharge", title: "Descarga parcial UHF", metrics: ["pd"] },
    { key: "surface-discharge", title: "Descarga superficial UHF", metrics: ["sd"] },
    { key: "other", title: "Otras variables", metrics: ["other"] },
  ];
  const groupedSections = metricGroups.map((group) => {
    const rows = rankedSensors.filter((sensor) => group.metrics.includes(sensor.metric));
    const fresh = rows.filter((sensor) => sensor.quality === "Válida" && sensor.numericValue !== null);
    const top = fresh.reduce<PortalSensor | null>((best, sensor) => !best || (sensor.numericValue ?? 0) > (best.numericValue ?? 0) ? sensor : best, null);
    return { ...group, rows, summary: `${rows.length} ${rows.length === 1 ? "sensor" : "sensores"}${top ? ` · máximo ${top.value} ${top.unit}` : ""}` };
  }).filter((group) => group.rows.length);
  const device = telemetry?.device;

  return <div className="point-overview">
    <div className="point-overview-main">
      {groupedSections.map((group) => <section className="panel point-group" key={group.key} aria-label={group.title}>
        <header><h2>{group.title}</h2><span>{group.summary}</span><button type="button" className="point-link" onClick={() => onNavigate("trends")}>Tendencia</button></header>
        <div className="point-table" role="table">
          <div className="point-row point-head" role="row"><span role="columnheader">Canal</span><span role="columnheader">Últimas 24 h</span><span role="columnheader" className="num">Valor</span><span role="columnheader">Respecto del umbral</span><span role="columnheader">Estado</span></div>
          {group.rows.map((sensor) => <PointChannelRow key={sensor.id} sensor={sensor} series={series[sensor.id]} onOpen={() => onOpenTrend(sensor.id)} />)}
        </div>
      </section>)}
      {!groupedSections.length && <section className="panel point-group"><TableEmptyState title="No hay canales visibles" detail="Usa Personalizar canales para elegir las variables de este resumen." /></section>}
    </div>

    <aside className="point-overview-side">
      <section className="panel point-side">
        <header><h2>{rankedAlarms.length === 1 ? "Alerta activa" : "Alertas activas"}</h2>{alarmTotal > 0 && <button type="button" className="point-link" onClick={() => onNavigate("alarms")}>Ver todas</button>}</header>
        {rankedAlarms.length === 0 ? <p className="point-empty">Sin alertas activas en este punto.</p> : rankedAlarms.slice(0, 3).map((alarm) => <article className={`point-alert ${alarm.severity}`} key={alarm.id}>
          <span className="point-alert-kind">{alarm.severity === "critical" ? "Crítica" : "Advertencia"} · {alarm.channelCode ? alarm.channelName ?? alarm.channelCode : "Comunicación"}</span>
          <strong>{alarm.title}</strong>
          <small>{[alarmValue(alarm) !== "—" ? alarmValue(alarm) : null, formatRelativeTime(alarm.openedAt).toLowerCase().replace(/^hace/, "abierta hace"), alarm.assignedToName ?? "sin asignar"].filter(Boolean).join(" · ")}</small>
          {alarm.status === "open" ? <div><button type="button" className="primary-button small" onClick={() => onAcknowledge(alarm.id)}>Reconocer</button><button type="button" className="secondary-button small" onClick={() => onNavigate("alarms")}>Asignar</button></div> : <em>Reconocida</em>}
        </article>)}
      </section>

      <section className="panel point-side">
        <header><h2>Cadena de adquisición</h2><button type="button" className="point-link" onClick={() => onNavigate("diagnostics")}>Diagnóstico</button></header>
        <ul className="point-chain">
          <li><i className={`dot ${device ? freshSensors.length ? "normal" : "warning" : "offline"}`} /><span><strong>{device?.code ?? "Controlador"}</strong><small>{device ? `${activeInputCount} de ${totalInputCount} entradas asignadas` : "No configurado"}</small></span><b>{latestReadingAt ? formatRelativeTime(latestReadingAt).replace(/^Hace /, "hace ") : "sin datos"}</b></li>
          <li><i className={`dot ${gatewayOnline ? "normal" : "critical"}`} /><span><strong>{telemetry?.gateway?.code ?? "Gateway"}</strong><small>{gatewayOnline ? "En línea" : "Sin comunicación"}</small></span><b>{telemetryAge(telemetry?.gateway?.lastSeenAt ?? null).replace("Actualizado ", "")}</b></li>
          <li><i className={`dot ${freshSensors.length ? "normal" : "offline"}`} /><span><strong>HoitLive Core</strong><small>{freshSensors.length} de {activeSensors.length} canales vigentes</small></span><b>vigencia {telemetry?.staleAfterSeconds ?? 30} s</b></li>
        </ul>
      </section>

      <section className="panel point-side">
        <header><h2>Equipo</h2></header>
        <dl className="point-facts">
          <dt>Controlador</dt><dd>{device?.code ?? "No configurado"}</dd>
          {pointRecord?.nominalVoltageKv ? <><dt>Tensión</dt><dd>{pointRecord.nominalVoltageKv} kV</dd></> : null}
          <dt>Ubicación</dt><dd>{telemetry?.point.area || "No informada"}</dd>
          <dt>Canales</dt><dd>{activeSensors.length} activos · {visibleSensors.length} visibles</dd>
        </dl>
      </section>
    </aside>
  </div>;
}

function MiniSparkline({ values, threshold, tone }: { values: number[]; threshold: number | null; tone: string }) {
  if (values.length < 2) return <svg className="point-spark" viewBox="0 0 120 26" aria-hidden="true"><line x1="0" x2="120" y1="25" y2="25" className="spark-empty" /></svg>;
  let low = Math.min(...values), high = Math.max(...values);
  const span = high - low || 1;
  const near = threshold !== null && threshold <= high + span * 1.5 && threshold >= low - span * 1.5;
  if (near && threshold !== null) { low = Math.min(low, threshold); high = Math.max(high, threshold); }
  if (high - low < 0.5) { low -= 0.5; high += 0.5; }
  const y = (value: number) => 24 - (value - low) / (high - low) * 22;
  return <svg className="point-spark" viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true">
    {near && threshold !== null && <line x1="0" x2="120" y1={y(threshold)} y2={y(threshold)} className="spark-threshold" />}
    <polyline points={values.map((value, index) => `${(index / (values.length - 1) * 120).toFixed(1)},${y(value).toFixed(1)}`).join(" ")} className={`spark-line ${tone}`} />
  </svg>;
}

function PointChannelRow({ sensor, series, onOpen }: { sensor: PortalSensor; series?: number[]; onOpen: () => void }) {
  const fresh = sensor.quality === "Válida" && sensor.numericValue !== null;
  const tone = !fresh ? "muted" : sensor.state;
  const reference = sensor.critical ?? sensor.warning;
  const percent = fresh && reference ? Math.round(sensor.numericValue! / reference * 100) : null;
  const warningPercent = sensor.warning !== null && reference ? sensor.warning / reference * 100 : null;
  const limits = [sensor.warning !== null ? `Advertencia ${sensor.warning}` : null, sensor.critical !== null ? `Crítico ${sensor.critical}` : null].filter(Boolean).join(" · ") || "Sin alarma";
  const state = !fresh ? (sensor.recordedAt ? `Sin dato · ${formatRelativeTime(sensor.recordedAt).replace(/^Hace /, "")}` : "Sin lecturas") : sensor.state === "critical" ? "Crítico" : sensor.state === "warning" ? "Advertencia" : "Normal";
  return <button type="button" role="row" className={`point-row tone-${tone}`} onClick={onOpen} aria-label={`${sensor.id} ${sensor.label}: ${fresh ? `${sensor.value} ${sensor.unit}` : "sin dato vigente"}, ${state}. Abrir tendencia`}>
    <span role="cell" className="point-channel"><strong>{sensor.id} <span>{sensor.label}</span></strong><small>{sensor.zone}</small></span>
    <span role="cell"><MiniSparkline values={series ?? []} threshold={sensor.warning} tone={tone} /></span>
    <span role="cell" className={`num point-value ${tone}`}>{fresh ? sensor.value : "—"}<small>{fresh ? sensor.unit : ""}</small></span>
    <span role="cell" className="point-limit"><span className="point-bar">{percent !== null && <i className={percent >= 100 ? "critical" : warningPercent !== null && percent >= warningPercent ? "warning" : percent >= 85 ? "near" : ""} style={{ width: `${Math.min(100, Math.max(2, percent))}%` }} />}{warningPercent !== null && warningPercent < 100 && <b style={{ left: `${warningPercent}%` }} />}</span><small>{limits}</small></span>
    <span role="cell" className={`point-state ${tone}`}>{state}</span>
  </button>;
}

function CabinetView({ onOpenTrend }: { onOpenTrend: (id: string) => void }) {
  const telemetryState = useContext(TelemetryContext);
  const telemetry = telemetryState.data;
  const sensors = useSensorData();
  const activeSensors = sensors.filter((sensor) => sensor.enabled);
  const visibleSensors = activeSensors.filter((sensor) => sensor.visible);
  const [selectedId, setSelectedId] = useState("");
  const detailRef = useRef<HTMLDivElement>(null);
  const selectChannel = (id: string) => {
    setSelectedId(id);
    // En pantallas angostas el detalle queda bajo el mapa: se lleva a la vista para que el toque tenga respuesta.
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1100px)").matches) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" }));
    }
  };
  const selected = visibleSensors.find((sensor) => sensor.id === selectedId) ?? visibleSensors[0] ?? null;
  const hasMeasurements = activeSensors.some((sensor) => sensor.recordedAt !== null);
  const conditionState = sensorGroupState(activeSensors);
  const overallState: SensorState | "loading" | "waiting" | "offline" | "error" = !telemetry && telemetryState.status === "loading" ? "loading" : !telemetry && telemetryState.status === "error" ? "error" : telemetry?.gateway?.state !== "online" ? "offline" : !hasMeasurements ? "waiting" : conditionState;
  const zoneCount = new Set(visibleSensors.map((sensor) => sensor.zone)).size;
  const hiddenChannels = activeSensors.length - visibleSensors.length;
  const thresholdText = (sensor: PortalSensor) => [sensor.warning !== null ? `Advertencia ${sensor.warning} ${sensor.unit}` : null, sensor.critical !== null ? `Crítico ${sensor.critical} ${sensor.unit}` : null].filter(Boolean).join(" · ") || "Sin alarma";
  const SelectedIcon = selected && (selected.metric === "temperature" || selected.metric === "ambient") ? Thermometer : selected?.metric === "humidity" ? Droplets : Activity;
  const selectedDisplayState: SensorState | "offline" = selected?.quality === "Válida" ? selected.state : "offline";
  const selectedStateLabel = selected?.quality === "Válida" ? selected.state === "critical" ? "Crítico" : selected.state === "warning" ? "Advertencia" : "Normal" : selected?.quality ?? "Sin lectura";
  const statusText = telemetryState.status === "loading" ? "Cargando canales" : telemetryState.status === "error" && !telemetry ? "Estado no verificado" : !activeSensors.length ? "Sin canales activos" : telemetry?.gateway?.state !== "online" ? "Sin comunicación" : !hasMeasurements ? "Esperando lecturas" : sensorStateText(activeSensors);

  return (
    <section className="cabinet-view-grid">
      <article className="panel cabinet-full-panel">
        <div className="panel-header"><div><h2>Distribución en la celda</h2><p>{visibleSensors.length} canales en {zoneCount} {zoneCount === 1 ? "zona" : "zonas"}{hiddenChannels ? ` · ${hiddenChannels} ocultos por tu selección` : ""}{telemetry?.point.nominalVoltageKv ? ` · ${telemetry.point.nominalVoltageKv} kV` : ""}</p></div><StatusPill state={overallState}>{statusText}</StatusPill></div>
        <CabinetDiagram selectedId={selected?.id} onSelect={selectChannel} />
        <div className="diagram-legend"><span><i className="dot-normal" />Normal</span><span><i className="dot-warning" />Advertencia</span><span><i className="dot-critical" />Crítico</span><span><i className="dot-disabled" />Sin dato vigente</span><small>Selecciona un canal para ver su detalle.</small></div>
      </article>
      <article className="panel sensor-panel" ref={detailRef}>
        {selected ? <div className={`selected-sensor-card selected-${selectedDisplayState}`} aria-live="polite">
          <div className="selected-sensor-head"><span className="selected-sensor-icon"><SelectedIcon size={21} /></span><div><small>Canal seleccionado</small><strong>{selected.id} · {selected.type}</strong></div><StatusPill state={selectedDisplayState}>{selectedStateLabel}</StatusPill></div>
          <div className="selected-sensor-value">{selected.value}<span>{selected.unit}</span></div>
          <p>{selected.label} · {selected.zone}</p>
          <dl><div><dt>Última lectura</dt><dd>{selected.trend.replace(/^Actualizado /, "")}</dd></div><div><dt>Umbrales</dt><dd>{thresholdText(selected)}</dd></div><div><dt>{selected.nativeRegister === null ? "Origen" : "Registro CAM-5"}</dt><dd>{selected.nativeRegister === null ? selected.register : `${selected.nativeRegister} · ${selected.register}`}</dd></div><div><dt>Calidad</dt><dd>{selected.quality}</dd></div></dl>
          <button type="button" onClick={() => onOpenTrend(selected.id)}>Abrir tendencia del canal <TrendingUp size={16} /></button>
        </div> : <div className="selected-sensor-empty"><EyeOff size={25} /><strong>{telemetryState.status === "loading" ? "Cargando canales" : telemetryState.status === "error" ? "Estado no verificado" : "No seleccionaste canales visibles"}</strong><p>{telemetryState.status === "loading" ? "Esperando la respuesta del gateway y del controlador CAM-5." : telemetryState.status === "error" ? "No fue posible consultar la telemetría. Esto no confirma una desconexión del equipo." : "Usa Personalizar canales para elegir las variables que quieres revisar."}</p></div>}
      </article>
    </section>
  );
}

function AlarmsView({ assetId, permissions, onSummaryChange, onOpenTrend }: { assetId: string; permissions: string[]; onSummaryChange: (summary: { critical: number; warning: number }) => void; onOpenTrend: (channelId: string, openedAt: string) => void }) {
  const notify = useFeedback();
  const confirm = useConfirm();
  const [tab, setTab] = useState<"events" | "rules">("events");
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState<"all" | PortalAlarm["severity"]>("all");
  const [workflowStatus, setWorkflowStatus] = useState<"all" | AlarmWorkflowStatus>("all");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<(PaginationMeta & { items: PortalAlarm[]; summary: { critical: number; warning: number; resolved: number; unassigned: number; mttaMinutes: number }; assignees: Array<{ id: string; name: string }> }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [events, setEvents] = useState<PortalAlarmEvent[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [noteInput, setNoteInput] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const closeNoteRef = useRef<HTMLInputElement>(null);
  const [ruleQuery, setRuleQuery] = useState("");
  const [ruleEnabled, setRuleEnabled] = useState<"all" | "true" | "false">("all");
  const [rulePage, setRulePage] = useState(1);
  const [ruleResult, setRuleResult] = useState<(PaginationMeta & { items: AlarmRuleRecord[]; summary: { total: number; enabled: number; evaluating: number; critical: number } }) | null>(null);
  const [ruleDrafts, setRuleDrafts] = useState<Record<string, Pick<AlarmRuleRecord, "enabled" | "warningThreshold" | "criticalThreshold" | "hysteresis" | "activationSamples" | "recoverySamples" | "staleAfterSeconds">>>({});
  const [ruleLoading, setRuleLoading] = useState(false);
  const [savingRule, setSavingRule] = useState("");
  const canOperate = permissions.includes("alarms.acknowledge");
  const canClose = permissions.includes("alarms.close");
  const canConfigure = permissions.includes("settings.write");

  const loadAlarms = async (silent = false) => {
    if (!assetId) return;
    if (!silent) setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ assetId, page: String(page), pageSize: "8", status: workflowStatus, severity });
      if (query.trim()) params.set("q", query.trim());
      const data = await portalRequest<PaginationMeta & { items: PortalAlarm[]; summary: { critical: number; warning: number; resolved: number; unassigned: number; mttaMinutes: number }; assignees: Array<{ id: string; name: string }> }>(`/api/v1/alarms?${params}`);
      setResult(data);
      onSummaryChange({ critical: data.summary.critical, warning: data.summary.warning });
      setSelectedId((current) => data.items.some((item) => item.id === current) ? current : data.items[0]?.id ?? "");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No fue posible cargar las alarmas.");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadAlarms(), 250);
    const stop = pollWhileVisible(() => void loadAlarms(true), 30_000);
    return () => { window.clearTimeout(timeout); stop(); };
    // La recarga depende únicamente de los filtros visibles y del punto activo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId, page, query, severity, workflowStatus]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    Promise.resolve()
      .then(() => { if (active) setDetailLoading(true); })
      .then(() => portalRequest<{ events: PortalAlarmEvent[] }>(`/api/v1/alarms/${encodeURIComponent(selectedId)}`))
      .then((data) => { if (active) setEvents(data.events); })
      .catch(() => { if (active) setEvents([]); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selectedId]);

  const loadRules = async () => {
    if (!assetId) return;
    setRuleLoading(true);
    try {
      const params = new URLSearchParams({ assetId, page: String(rulePage), pageSize: "10", enabled: ruleEnabled });
      if (ruleQuery.trim()) params.set("q", ruleQuery.trim());
      const data = await portalRequest<PaginationMeta & { items: AlarmRuleRecord[]; summary: { total: number; enabled: number; evaluating: number; critical: number } }>(`/api/v1/alarm-rules?${params}`);
      setRuleResult(data);
      setRuleDrafts(Object.fromEntries(data.items.map((rule) => [rule.id, {
        enabled: rule.enabled,
        warningThreshold: rule.warningThreshold,
        criticalThreshold: rule.criticalThreshold,
        hysteresis: rule.hysteresis,
        activationSamples: rule.activationSamples,
        recoverySamples: rule.recoverySamples,
        staleAfterSeconds: rule.staleAfterSeconds,
      }])));
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible cargar las reglas.", "warning");
    } finally {
      setRuleLoading(false);
    }
  };

  useEffect(() => {
    if (tab !== "rules") return;
    const timeout = window.setTimeout(() => void loadRules(), 250);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId, ruleEnabled, rulePage, ruleQuery, tab]);

  const selected = result?.items.find((alarm) => alarm.id === selectedId) ?? null;
  const selectAlarm = (id: string) => {
    setSelectedId(id);
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1279px)").matches) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.requestAnimationFrame(() => document.querySelector(".event-detail-panel")?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" }));
    }
  };
  const statusText = (status: AlarmWorkflowStatus) => status === "open" ? "Abierta" : status === "acknowledged" ? "Reconocida" : status === "resolved" ? "Atendida" : "Cerrada";
  const eventText = (type: string) => ({
    opened: "Alarma creada por el motor de reglas",
    observed: "Condición observada nuevamente",
    acknowledged: "Evento reconocido",
    resolved_automatically: "Condición normalizada automáticamente",
    resolved_manually: "Marcada como atendida",
    resolved_rule_disabled: "Atendida al desactivar la regla",
    closed: "Evento cerrado",
    reopened_automatically: "Evento reabierto por recurrencia",
    reopened_manually: "Evento reabierto manualmente",
    assigned: "Responsable asignado",
    unassigned: "Responsable eliminado",
    note_added: "Nota operativa agregada",
    work_order_created: "Orden de trabajo vinculada",
    escalated: "Severidad escalada",
    source_changed: "Origen de la alarma actualizado",
  }[type] ?? type.replaceAll("_", " "));

  const updateAlarm = async (action: string, body: Record<string, unknown> = {}) => {
    if (!selected) return;
    setBusyAction(action);
    try {
      await portalRequest(`/api/v1/alarms/${encodeURIComponent(selected.id)}`, { method: "PATCH", body: JSON.stringify({ action, ...body }) });
      notify(action === "add_note" ? "Nota agregada a la trazabilidad." : `Alarma ${selected.code} actualizada.`);
      setNoteInput("");
      await loadAlarms(true);
      const detail = await portalRequest<{ events: PortalAlarmEvent[] }>(`/api/v1/alarms/${encodeURIComponent(selected.id)}`);
      setEvents(detail.events);
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible actualizar la alarma.", "warning");
    } finally {
      setBusyAction("");
    }
  };

  const requestAlarmClose = () => {
    if (!selected) return;
    const note = noteInput.trim();
    if (note.length < 3) {
      notify("Escribe una nota de cierre de al menos 3 caracteres para conservar la trazabilidad.", "warning");
      closeNoteRef.current?.focus();
      return;
    }
    confirm({
      title: `Cerrar ${selected.code}`,
      detail: `Se cerrará el evento y se guardará como evidencia la nota: “${note}”.`,
      confirmLabel: "Cerrar evento",
      tone: "danger",
      onConfirm: () => void updateAlarm("close", { note }),
    });
  };

  const updateRuleDraft = (id: string, key: keyof (typeof ruleDrafts)[string], value: number | boolean) => setRuleDrafts((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));
  const saveRule = async (rule: AlarmRuleRecord) => {
    const draft = ruleDrafts[rule.id];
    if (!draft) return;
    setSavingRule(rule.id);
    try {
      await portalRequest(`/api/v1/alarm-rules/${encodeURIComponent(rule.id)}`, { method: "PATCH", body: JSON.stringify(draft) });
      notify(`Regla de ${rule.channelCode} guardada.`);
      await loadRules();
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible guardar la regla.", "warning");
    } finally {
      setSavingRule("");
    }
  };

  if (!assetId) return <article className="panel"><TableEmptyState title="Selecciona un punto de medición" detail="Las alarmas y reglas se administran dentro del contexto operacional activo." /></article>;
  return <>
    <div className="alarm-module-tabs"><div role="tablist" aria-label="Alarmas y reglas"><button role="tab" aria-selected={tab === "events"} className={tab === "events" ? "active" : ""} onClick={() => setTab("events")}><BellRing size={17} aria-hidden="true" /> Eventos</button><button role="tab" aria-selected={tab === "rules"} className={tab === "rules" ? "active" : ""} onClick={() => setTab("rules")}><Settings size={17} aria-hidden="true" /> Reglas y umbrales</button></div><span>Evaluación automática sobre cada lectura recibida</span></div>
    {tab === "events" ? <>
      <section className="alarm-summary-strip" aria-label="Resumen de alertas">
        <span className="critical"><AlertTriangle size={15} aria-hidden="true" /><strong>{result?.summary.critical ?? 0}</strong> {(result?.summary.critical ?? 0) === 1 ? "crítica activa" : "críticas activas"}</span>
        <span className="warning"><BellRing size={15} aria-hidden="true" /><strong>{result?.summary.warning ?? 0}</strong> {(result?.summary.warning ?? 0) === 1 ? "advertencia activa" : "advertencias activas"}</span>
        <span><Users size={15} aria-hidden="true" /><strong>{result?.summary.unassigned ?? 0}</strong> sin responsable</span>
        <span title="Tiempo promedio entre que se abre una alarma y alguien la reconoce"><Clock3 size={15} aria-hidden="true" />Tiempo medio de reconocimiento: <strong>{result?.summary.mttaMinutes ?? 0} min</strong></span>
      </section>
      <article className="panel alarm-table-panel">
        <div className="alarm-toolbar"><label className="search-field"><Search size={17} /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Buscar código, canal, activo o mensaje…" /></label><div className="alarm-filters"><label className="status-filter"><span>Estado</span><select value={workflowStatus} onChange={(event) => { setWorkflowStatus(event.target.value as typeof workflowStatus); setPage(1); }}><option value="all">Todos</option><option value="open">Abiertas</option><option value="acknowledged">Reconocidas</option><option value="resolved">Atendidas</option><option value="closed">Cerradas</option></select><ChevronDown size={13} /></label><div className="segmented">{(["all", "critical", "warning", "normal"] as const).map((item) => <button key={item} className={severity === item ? "active" : ""} onClick={() => { setSeverity(item); setPage(1); }}>{item === "all" ? "Todas" : item === "critical" ? "Críticas" : item === "warning" ? "Advertencias" : "Informativas"}</button>)}</div></div></div>
        {error ? <div className="load-error"><AlertTriangle size={18} />{error}<button onClick={() => void loadAlarms()}>Reintentar</button></div> : <div className="alarm-table-wrap"><div className="alarm-table"><div className="alarm-table-head"><span>Severidad</span><span>Evento</span><span>Abierta</span><span>Valor</span><span>Estado</span></div>{loading ? <TableEmptyState title="Cargando eventos" detail="Consultando alarmas y trazabilidad del punto activo." /> : result?.items.map((alarm) => <div className={`alarm-table-row ${selectedId === alarm.id ? "selected" : ""}`} key={alarm.id}><span><StatusPill state={alarm.severity === "normal" ? "info" : alarm.severity}>{alarm.severity === "critical" ? "Crítica" : alarm.severity === "warning" ? "Advertencia" : "Informativa"}</StatusPill></span><span className="event-cell"><strong>{alarm.title}</strong><small>{alarm.assetName}{alarm.channelName ? ` · ${alarm.channelName}` : ""}</small></span><span>{formatRelativeTime(alarm.openedAt)}</span><span><strong>{alarmValue(alarm)}</strong></span><span className={`workflow-state workflow-${alarm.status}`}>{statusText(alarm.status)}</span><button type="button" className="alarm-row-select" aria-pressed={selectedId === alarm.id} aria-label={`Gestionar ${alarm.title}`} onClick={() => selectAlarm(alarm.id)} /></div>)}{!loading && !result?.items.length && <TableEmptyState title="No hay eventos con estos filtros" detail="El motor conservará aquí las alarmas que genere la telemetría." />}</div></div>}
        {result && <Pagination page={result.page} totalPages={result.totalPages} total={result.total} pageSize={result.pageSize} onPageChange={setPage} itemLabel="eventos" />}
        {selected && <section className={`event-detail-panel event-${selected.severity}`}><div className="event-detail-header"><span className="event-detail-icon"><AlertTriangle size={20} /></span><div><span className="eyebrow">{selected.kind === "communication" ? "Comunicación" : selected.kind === "data_quality" ? "Calidad de datos" : "Umbral"}</span><h2>{selected.title}</h2><p>{selected.detail || `${selected.assetName} · ${selected.channelName ?? "Punto de medición"}`}</p></div><span className={`workflow-badge workflow-${selected.status}`}>{statusText(selected.status)}</span></div><div className="event-workspace"><div className="event-management"><dl className="event-facts"><div><dt>Valor detectado</dt><dd>{alarmValue(selected)}</dd></div><div><dt>Última observación</dt><dd>{formatDateTime(selected.lastObservedAt)}</dd></div><div><dt>Responsable</dt><dd><select aria-label="Responsable" disabled={!canOperate || busyAction !== ""} value={selected.assignedToId ?? ""} onChange={(event) => void updateAlarm("assign", { assignedTo: event.target.value || null })}><option value="">Sin asignar</option>{result?.assignees.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></dd></div></dl><div className="event-actions">{selected.channelCode && <button className="secondary-button" onClick={() => onOpenTrend(selected.channelCode!, selected.openedAt)}><TrendingUp size={15} /> Ver tendencia de origen</button>}{selected.status === "open" && canOperate && <button className="primary-button" disabled={busyAction !== ""} onClick={() => void updateAlarm("acknowledge")}><CheckCircle2 size={15} /> Reconocer</button>}{selected.status !== "closed" && selected.status !== "resolved" && canClose && <button className="secondary-button" disabled={busyAction !== ""} onClick={() => void updateAlarm("resolve")}><ShieldCheck size={15} /> Marcar atendida</button>}{(selected.status === "closed" || selected.status === "resolved") && canClose && <button className="secondary-button" disabled={busyAction !== ""} onClick={() => void updateAlarm("reopen")}>Reabrir</button>}</div>{!canOperate && !canClose && <p className="permission-note"><ShieldCheck size={15} /> Tu perfil puede consultar la trazabilidad, sin modificarla.</p>}</div><div className="event-timeline"><h3>Línea de tiempo</h3>{detailLoading ? <p>Cargando trazabilidad…</p> : events.map((event) => <div key={event.id}><span className={`timeline-dot ${event.type.includes("resolved") || event.type === "closed" ? "normal" : event.type === "opened" ? selected.severity : "info"}`} /><p><strong>{eventText(event.type)}</strong><small>{formatDateTime(event.createdAt)} · {event.actorName}{event.note ? ` · ${event.note}` : ""}</small></p></div>)}</div></div>{(canOperate || (selected.status === "resolved" && canClose)) && <form className={`event-note-form ${selected.status === "resolved" ? "closing" : ""}`} onSubmit={(event) => { event.preventDefault(); if (selected.status === "resolved") requestAlarmClose(); else if (noteInput.trim().length >= 3) void updateAlarm("add_note", { note: noteInput.trim() }); }}><label className="event-note-field" htmlFor="alarm-note"><span>{selected.status === "resolved" ? "Nota de cierre obligatoria" : "Nota de seguimiento"}</span><input ref={closeNoteRef} id="alarm-note" value={noteInput} onChange={(event) => setNoteInput(event.target.value)} placeholder={selected.status === "resolved" ? "Ej.: Comunicación restablecida y verificada" : "Describe la acción o evidencia…"} />{selected.status === "resolved" && <small>Escribe al menos 3 caracteres. La nota quedará registrada en la línea de tiempo.</small>}</label><button type="submit" disabled={busyAction !== "" || (selected.status !== "resolved" && noteInput.trim().length < 3)}>{busyAction === "close" ? <Refresh className="spin" size={15} /> : selected.status === "resolved" ? <ShieldCheck size={15} /> : null}{selected.status === "resolved" ? "Cerrar evento" : "Agregar nota"}</button></form>}</section>}
      </article>
    </> : <article className="panel alarm-rules-panel"><div className="alarm-rule-summary"><div><span>Reglas configuradas</span><strong>{ruleResult?.summary.total ?? 0}</strong></div><div><span>Activas</span><strong>{ruleResult?.summary.enabled ?? 0}</strong></div><div><span>Evaluadas por telemetría</span><strong>{ruleResult?.summary.evaluating ?? 0}</strong></div><div><span>En estado crítico</span><strong>{ruleResult?.summary.critical ?? 0}</strong></div></div><div className="alarm-toolbar"><label className="search-field"><Search size={17} /><input value={ruleQuery} onChange={(event) => { setRuleQuery(event.target.value); setRulePage(1); }} placeholder="Buscar canal, nombre o zona…" /></label><label className="status-filter"><span>Regla</span><select value={ruleEnabled} onChange={(event) => { setRuleEnabled(event.target.value as typeof ruleEnabled); setRulePage(1); }}><option value="all">Todas</option><option value="true">Activas</option><option value="false">Desactivadas</option></select><ChevronDown size={13} /></label></div><div className="alarm-rule-table-wrap"><div className="alarm-rule-table"><div className="alarm-rule-head"><span>Canal</span><span>Estado</span><span>Advertencia</span><span>Crítico</span><span>Histéresis</span><span>Activación</span><span>Recuperación</span><span>Dato atrasado</span><span>Acción</span></div>{ruleLoading ? <TableEmptyState title="Cargando reglas" detail="Consultando umbrales persistentes." /> : ruleResult?.items.map((rule) => { const draft = ruleDrafts[rule.id]; if (!draft) return null; return <div className="alarm-rule-row" key={rule.id}><span className="rule-channel"><strong>{rule.channelCode}</strong><small>{rule.channelName} · {rule.zone ?? rule.assetCode}</small></span><span><label className="rule-switch"><input type="checkbox" checked={draft.enabled} disabled={!canConfigure} onChange={(event) => updateRuleDraft(rule.id, "enabled", event.target.checked)} /><i /><small>{draft.enabled ? "Activa" : "Inactiva"}</small></label></span><span><input type="number" step="0.1" value={draft.warningThreshold} disabled={!canConfigure} onChange={(event) => updateRuleDraft(rule.id, "warningThreshold", Number(event.target.value))} /><small>{rule.unit}</small></span><span><input type="number" step="0.1" value={draft.criticalThreshold} disabled={!canConfigure} onChange={(event) => updateRuleDraft(rule.id, "criticalThreshold", Number(event.target.value))} /><small>{rule.unit}</small></span><span><input type="number" step="0.1" min="0" value={draft.hysteresis} disabled={!canConfigure} onChange={(event) => updateRuleDraft(rule.id, "hysteresis", Number(event.target.value))} /></span><span><input type="number" min="1" max="100" value={draft.activationSamples} disabled={!canConfigure} onChange={(event) => updateRuleDraft(rule.id, "activationSamples", Number(event.target.value))} /><small>muestras</small></span><span><input type="number" min="1" max="100" value={draft.recoverySamples} disabled={!canConfigure} onChange={(event) => updateRuleDraft(rule.id, "recoverySamples", Number(event.target.value))} /><small>muestras</small></span><span><input type="number" min="1" max="86400" value={draft.staleAfterSeconds} disabled={!canConfigure} onChange={(event) => updateRuleDraft(rule.id, "staleAfterSeconds", Number(event.target.value))} /><small>segundos</small></span><span><button className="ghost-button" disabled={!canConfigure || savingRule === rule.id} onClick={() => void saveRule(rule)}>{savingRule === rule.id ? <Refresh className="spin" size={15} /> : <Save size={15} />} Guardar</button></span></div>})}{!ruleLoading && !ruleResult?.items.length && <TableEmptyState title="No hay reglas configuradas" detail="Configura los canales del punto antes de habilitar alarmas." />}</div></div>{ruleResult && <Pagination page={ruleResult.page} totalPages={ruleResult.totalPages} total={ruleResult.total} pageSize={ruleResult.pageSize} onPageChange={setRulePage} itemLabel="reglas" />}<div className="alarm-rule-note"><ShieldCheck size={18} /><p><strong>Control contra falsos positivos</strong><span>La regla exige muestras consecutivas, aplica histéresis para recuperar y conserva el estado del motor en la base de datos.</span></p></div></article>}
  </>;
}

function clientLogoUrl(clientId: string, version: string) {
  return `/api/v1/clients/${encodeURIComponent(clientId)}/logo?v=${encodeURIComponent(version)}`;
}

/** Logo servido por la API autenticada; next/image no aplica porque su optimizador no envía la cookie de sesión. */
function ClientLogoImage({ clientId, version, alt, onError }: { clientId: string; version: string; alt: string; onError?: () => void }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={clientLogoUrl(clientId, version)} alt={alt} onError={onError} />;
}

/** Marca de la barra lateral: logo del cliente activo con "Monitoreo por HoitLive Core", o la marca HoitLive. */
function SidebarBrand({ clientId, clientName, logoUpdatedAt }: { clientId: string; clientName: string; logoUpdatedAt?: string | null }) {
  const [failedVersion, setFailedVersion] = useState<string | null>(null);
  if (logoUpdatedAt && failedVersion !== logoUpdatedAt) {
    return <div className="client-brand">
      <span className="client-logo-frame"><ClientLogoImage clientId={clientId} version={logoUpdatedAt} alt={clientName} onError={() => setFailedVersion(logoUpdatedAt)} /></span>
      <small className="client-brand-powered"><Zap size={11} strokeWidth={2.4} /> Monitoreo por <strong>HoitLive</strong> Core</small>
    </div>;
  }
  return <>
    <span className="brand-mark"><Zap size={22} strokeWidth={2.3} /></span>
    <div className="brand-copy"><span className="brand-name"><strong>HoitLive</strong><b>Core</b></span><small>Monitoreo de condición eléctrica</small></div>
  </>;
}

const CLIENT_LOGO_ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml";
const CLIENT_LOGO_MAX_KB = 300;

/** Carga, reemplazo y eliminación del logo de un cliente desde el editor de estructura. */
function ClientLogoField({ clientId, clientName, logoUpdatedAt, onChanged }: { clientId: string; clientName: string; logoUpdatedAt: string | null; onChanged: (logoUpdatedAt: string | null) => void }) {
  const notify = useFeedback();
  const inputRef = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState(logoUpdatedAt);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File) => {
    if (file.size > CLIENT_LOGO_MAX_KB * 1024) { notify(`El logo no puede superar ${CLIENT_LOGO_MAX_KB} KB.`, "warning"); return; }
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/clients/${encodeURIComponent(clientId)}/logo`, { method: "PUT", credentials: "include", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      const payload = await response.json().catch(() => null) as { logoUpdatedAt?: string | null; error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || "No fue posible guardar el logo.");
      setVersion(payload?.logoUpdatedAt ?? null);
      onChanged(payload?.logoUpdatedAt ?? null);
      notify("Logo del cliente actualizado.", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No fue posible guardar el logo.", "warning");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/clients/${encodeURIComponent(clientId)}/logo`, { method: "DELETE", credentials: "include" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error || "No fue posible quitar el logo.");
      }
      setVersion(null);
      onChanged(null);
      notify("Se quitó el logo; el portal mostrará la marca HoitLive Core.", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No fue posible quitar el logo.", "warning");
    } finally {
      setBusy(false);
    }
  };

  return <div className="client-logo-field field-wide">
    <span className="client-logo-field-label">Logo del cliente</span>
    <div className="client-logo-field-body">
      <span className="client-logo-frame client-logo-preview">{version ? <ClientLogoImage clientId={clientId} version={version} alt={`Logo de ${clientName}`} /> : <em>Sin logo</em>}</span>
      <div>
        <p>Se muestra en la barra lateral a los usuarios de este cliente, junto a «Monitoreo por HoitLive Core». PNG, JPG, WebP o SVG de hasta {CLIENT_LOGO_MAX_KB} KB; idealmente horizontal y con fondo transparente.</p>
        <div className="client-logo-actions">
          <input ref={inputRef} type="file" accept={CLIENT_LOGO_ACCEPT} hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
          <button type="button" className="secondary-button" disabled={busy} onClick={() => inputRef.current?.click()}><Upload size={15} /> {busy ? "Guardando…" : version ? "Reemplazar logo" : "Subir logo"}</button>
          {version && <button type="button" className="secondary-button" disabled={busy} onClick={() => void remove()}><Trash size={15} /> Quitar</button>}
        </div>
      </div>
    </div>
  </div>;
}

/**
 * Suspensión comercial del cliente (p. ej. por falta de pago). Sus usuarios dejan de entrar al portal,
 * pero los gateways siguen enviando y la telemetría y las alarmas continúan. Solo para personal de HOIT.
 */
function ClientSuspensionField({ clientId, clientName, suspendedAt, suspendedReason, onChanged }: { clientId: string; clientName: string; suspendedAt: string | null; suspendedReason: string | null; onChanged: () => void }) {
  const notify = useFeedback();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (action: "suspend" | "resume") => {
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/clients/${encodeURIComponent(clientId)}/suspension`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason }) });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || "No fue posible cambiar el estado del servicio.");
      notify(action === "suspend" ? `${clientName} quedó suspendido: sus usuarios ya no pueden entrar al portal.` : `${clientName} fue reactivado.`, "success");
      setReason("");
      onChanged();
    } catch (error) {
      notify(error instanceof Error ? error.message : "No fue posible cambiar el estado del servicio.", "warning");
    } finally {
      setBusy(false);
    }
  };

  return <div className="client-logo-field field-wide">
    <span className="client-logo-field-label">Servicio</span>
    <div className="client-logo-field-body client-license-body">
      <div>
        {suspendedAt
          ? <p><strong>Suspendido desde el {new Date(suspendedAt).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })}</strong> · Motivo: {suspendedReason || "sin indicar"}. Sus usuarios no pueden entrar al portal; los gateways siguen enviando y las alarmas continúan.</p>
          : <p>Suspender impide que los usuarios de este cliente entren al portal, por ejemplo por falta de pago. Los gateways siguen enviando y la telemetría, el histórico y las alarmas continúan. El personal de HOIT mantiene el acceso.</p>}
        <div className="client-logo-actions">
          {suspendedAt
            ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void submit("resume")}>{busy ? "Reactivando…" : "Reactivar servicio"}</button>
            : <><input aria-label="Motivo de la suspensión" placeholder="Motivo (p. ej. factura de octubre impaga)" maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} /><button type="button" className="secondary-button" disabled={busy || reason.trim().length < 3} onClick={() => void submit("suspend")}>{busy ? "Suspendiendo…" : "Suspender servicio"}</button></>}
        </div>
      </div>
    </div>
  </div>;
}

type ClientLicenseUsage = { clientId: string; clientName: string; userLimit: number | null; userUsed: number; partnerName: string | null; partnerLimit: number | null; partnerUsed: number };

/** Licencias contratadas por el cliente: usuarios propios y del integrador que lo administra. Solo para personal de HOIT. */
function ClientLicensesField({ clientId, clientName, userLicenseLimit, partnerName, partnerLicenseLimit, onChanged }: { clientId: string; clientName: string; userLicenseLimit: number | null; partnerName: string | null; partnerLicenseLimit: number | null; onChanged: () => void }) {
  const notify = useFeedback();
  const [form, setForm] = useState({ userLicenseLimit: userLicenseLimit === null ? "" : String(userLicenseLimit), partnerName: partnerName ?? "", partnerLicenseLimit: partnerLicenseLimit === null ? "" : String(partnerLicenseLimit) });
  const [usage, setUsage] = useState<ClientLicenseUsage | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    portalRequest<{ licenses: ClientLicenseUsage }>(`/api/v1/clients/${encodeURIComponent(clientId)}/licenses`)
      .then((data) => { if (active) setUsage(data.licenses); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [clientId]);

  const save = async () => {
    setBusy(true);
    try {
      const data = await portalRequest<{ licenses: ClientLicenseUsage }>(`/api/v1/clients/${encodeURIComponent(clientId)}/licenses`, {
        method: "PUT",
        body: JSON.stringify({ userLicenseLimit: form.userLicenseLimit.trim() === "" ? null : Number(form.userLicenseLimit), partnerName: form.partnerName, partnerLicenseLimit: form.partnerLicenseLimit.trim() === "" ? null : Number(form.partnerLicenseLimit) }),
      });
      setUsage(data.licenses);
      notify(`Licencias de ${clientName} actualizadas.`, "success");
      onChanged();
    } catch (error) {
      notify(error instanceof Error ? error.message : "No fue posible guardar las licencias.", "warning");
    } finally {
      setBusy(false);
    }
  };

  const used = (count: number | undefined, limit: number | null) => `${count ?? 0} en uso${limit === null ? " · sin límite" : ` de ${limit}`}`;
  return <div className="client-logo-field field-wide">
    <span className="client-logo-field-label">Licencias</span>
    <div className="client-logo-field-body client-license-body">
      <div>
        <p>Usuarios activos o invitados que pueden tener acceso. Los suspendidos liberan su licencia y el personal de HOIT no ocupa ninguna. Deja vacío para no limitar.</p>
        <div className="client-license-grid">
          <label><span>Usuarios de {clientName}</span><input type="number" min={0} max={10000} inputMode="numeric" placeholder="Sin límite" value={form.userLicenseLimit} onChange={(event) => setForm({ ...form, userLicenseLimit: event.target.value })} /><small>{used(usage?.userUsed, usage?.userLimit ?? null)}</small></label>
          <label><span>Integrador</span><input maxLength={180} placeholder="Nombre (opcional)" value={form.partnerName} onChange={(event) => setForm({ ...form, partnerName: event.target.value })} /><small>Empresa que administra al cliente.</small></label>
          <label><span>Usuarios del integrador</span><input type="number" min={0} max={10000} inputMode="numeric" placeholder="Sin límite" disabled={!form.partnerName.trim()} value={form.partnerLicenseLimit} onChange={(event) => setForm({ ...form, partnerLicenseLimit: event.target.value })} /><small>{form.partnerName.trim() ? used(usage?.partnerUsed, usage?.partnerLimit ?? null) : "Indica primero el integrador."}</small></label>
        </div>
        <div className="client-logo-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar licencias"}</button></div>
      </div>
    </div>
  </div>;
}

function OperationalHierarchyView({
  hierarchy,
  loading,
  permissions,
  platformStaff,
  onReload,
  onSwitchSite,
  onClientLogoChanged,
}: {
  hierarchy: PortalHierarchy | null;
  loading: boolean;
  permissions: string[];
  platformStaff: boolean;
  onReload: () => Promise<void>;
  onSwitchSite: (siteId: string) => Promise<void>;
  onClientLogoChanged: (clientId: string, logoUpdatedAt: string | null) => void;
}) {
  type Resource = "client" | "site" | "point" | "gateway" | "controller";
  type EditableResource = PortalHierarchy["clients"][number] | PortalHierarchy["sites"][number] | PortalHierarchy["points"][number] | PortalHierarchy["gateways"][number] | PortalHierarchy["controllers"][number];
  type EditorState = { resource: Resource; id: string; code: string; name: string; active: boolean; legalName: string; taxId: string; contactEmail: string; description: string; timezone: string; area: string; voltage: string; ipAddress: string; serialNumber: string; host: string; port: string; unitId: string; protocol: string; position: string };
  const notify = useFeedback();
  const confirm = useConfirm();
  const [tab, setTab] = useState<"structure" | "connections">("structure");
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [resource, setResource] = useState<Resource>("point");
  const [saving, setSaving] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [editorSaving, setEditorSaving] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", clientId: "", area: "", voltage: "", ipAddress: "", pointId: "", gatewayId: "", host: "", port: "502", unitId: "1", type: "switchgear_cabinet" });

  const canManageClients = permissions.includes("users.manage");
  const canManagePoints = permissions.includes("assets.write");
  const canManageConnections = permissions.includes("settings.write");
  const availableResources: Array<{ value: Resource; label: string }> = [
    // Crear clientes es de HOIT (define licencias y facturación); un administrador puede crear sitios de su cliente.
    ...(canManageClients && platformStaff ? [{ value: "client" as const, label: "Cliente" }] : []),
    ...(canManageClients ? [{ value: "site" as const, label: "Sitio" }] : []),
    ...(canManagePoints ? [{ value: "point" as const, label: "Punto de medición" }] : []),
    ...(canManageConnections ? [{ value: "gateway" as const, label: "Gateway" }, { value: "controller" as const, label: "Controlador CAM5" }] : []),
  ];
  const resourceLabels: Record<Resource, string> = { client: "Cliente", site: "Sitio", point: "Punto de medición", gateway: "Gateway", controller: "Controlador CAM5" };
  const filteredPoints = (hierarchy?.points ?? []).filter((point) => `${point.code} ${point.name} ${point.area ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const filteredGateways = (hierarchy?.gateways ?? []).filter((gateway) => `${gateway.code} ${gateway.name} ${gateway.ipAddress ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const filteredControllers = (hierarchy?.controllers ?? []).filter((controller) => `${controller.code} ${controller.name} ${controller.host}`.toLowerCase().includes(query.toLowerCase()));
  const pointPage = useClientPagination(filteredPoints, 6);
  const gatewayPage = useClientPagination(filteredGateways, 6);
  const controllerPage = useClientPagination(filteredControllers, 8);

  const resetForm = () => setForm({ code: "", name: "", clientId: hierarchy?.active.clientId ?? "", area: "", voltage: "", ipAddress: "", pointId: "", gatewayId: "", host: "", port: "502", unitId: "1", type: "switchgear_cabinet" });
  const changeResource = (value: Resource) => { setResource(value); resetForm(); };
  const openEditor = (nextResource: Resource, value: EditableResource) => {
    const item = value as unknown as Record<string, unknown>;
    const field = (key: string) => typeof item[key] === "string" ? String(item[key]) : "";
    setEditor({
      resource: nextResource,
      id: String(item.id),
      code: String(item.code),
      name: String(item.name),
      active: item.active !== false,
      legalName: field("legalName"),
      taxId: field("taxId"),
      contactEmail: field("contactEmail"),
      description: field("description"),
      timezone: field("timezone") || "America/Santiago",
      area: field("area"),
      voltage: item.nominalVoltageKv === null || item.nominalVoltageKv === undefined ? "" : String(item.nominalVoltageKv),
      ipAddress: field("ipAddress"),
      serialNumber: field("serialNumber"),
      host: field("host"),
      port: item.port === undefined ? "502" : String(item.port),
      unitId: item.unitId === undefined ? "1" : String(item.unitId),
      protocol: field("protocol") || "modbus_tcp",
      position: field("position"),
    });
  };
  const createResource = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!hierarchy) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { resource, code: form.code, name: form.name };
      if (resource === "site") Object.assign(payload, { clientId: form.clientId || hierarchy.active.clientId, timezone: "America/Santiago" });
      if (resource === "point") Object.assign(payload, { siteId: hierarchy.active.siteId, area: form.area, type: form.type, nominalVoltageKv: form.voltage ? Number(form.voltage) : undefined });
      if (resource === "gateway") Object.assign(payload, { siteId: hierarchy.active.siteId, ipAddress: form.ipAddress });
      if (resource === "controller") Object.assign(payload, { pointId: form.pointId, gatewayId: form.gatewayId, host: form.host, port: Number(form.port), unitId: Number(form.unitId) });
      await portalRequest("/api/v1/hierarchy", { method: "POST", body: JSON.stringify(payload) });
      await onReload();
      notify(`${availableResources.find((item) => item.value === resource)?.label ?? "Elemento"} registrado correctamente.`);
      setShowCreate(false);
      resetForm();
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible guardar el elemento.", "warning");
    } finally {
      setSaving(false);
    }
  };

  const updateResource = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editor) return;
    setEditorSaving(true);
    try {
      const payload: Record<string, unknown> = { resource: editor.resource, id: editor.id, name: editor.name, active: editor.active };
      if (editor.resource === "client") Object.assign(payload, { legalName: editor.legalName, taxId: editor.taxId, contactEmail: editor.contactEmail });
      if (editor.resource === "site") Object.assign(payload, { description: editor.description, timezone: editor.timezone });
      if (editor.resource === "point") Object.assign(payload, { area: editor.area, nominalVoltageKv: editor.voltage ? Number(editor.voltage) : null });
      if (editor.resource === "gateway") Object.assign(payload, { ipAddress: editor.ipAddress, serialNumber: editor.serialNumber });
      if (editor.resource === "controller") Object.assign(payload, editor.protocol === "ble" ? { position: editor.position } : { host: editor.host, port: Number(editor.port), unitId: Number(editor.unitId), position: editor.position });
      await portalRequest("/api/v1/hierarchy", { method: "PATCH", body: JSON.stringify(payload) });
      await onReload();
      notify(`${editor.name} actualizado correctamente.`);
      setEditor(null);
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible actualizar el elemento.", "warning");
    } finally {
      setEditorSaving(false);
    }
  };

  const deleteResource = async (target: EditorState) => {
    setEditorSaving(true);
    try {
      await portalRequest("/api/v1/hierarchy", { method: "DELETE", body: JSON.stringify({ resource: target.resource, id: target.id }) });
      setEditor(null);
      await onReload();
      notify(`${target.name} eliminado correctamente.`);
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible eliminar el elemento.", "warning");
    } finally {
      setEditorSaving(false);
    }
  };

  const requestDelete = () => {
    if (!editor) return;
    const target = editor;
    confirm({
      title: `Eliminar ${target.name}`,
      detail: "La eliminación solo se realizará si no existen dependencias ni telemetría. Si conserva trazabilidad, el sistema te pedirá desactivarlo.",
      confirmLabel: "Eliminar definitivamente",
      tone: "danger",
      onConfirm: () => void deleteResource(target),
    });
  };

  if (loading && !hierarchy) return <section className="panel hierarchy-loading"><Refresh className="spin" size={20} /> Cargando estructura operacional…</section>;
  if (!hierarchy) return <section className="panel permission-state"><span><AlertTriangle size={26} /></span><div><span className="eyebrow">Estructura no disponible</span><h2>No fue posible consultar la organización</h2><p>Revisa la conexión con la base de datos e inténtalo nuevamente.</p></div></section>;

  const activeSite = hierarchy.sites.find((site) => site.id === hierarchy.active.siteId);
  const activeGateway = hierarchy.gateways.find((gateway) => gateway.active);
  const stateLabel = (state: string, active = true) => !active ? "Desactivado" : state === "online" || state === "active" || state === "normal" ? "Operativo" : state === "commissioning" || state === "pending" ? "En puesta en marcha" : state === "warning" || state === "degraded" ? "Atención" : state === "critical" ? "Crítico" : state === "maintenance" ? "Mantenimiento" : "Sin conexión";

  return <>
    <section className="module-summary-strip" aria-label="Resumen de la estructura">
      <span><Building2 size={15} aria-hidden="true" /><strong>{hierarchy.clients.length}</strong> {hierarchy.clients.length === 1 ? "cliente" : "clientes"} · <strong>{hierarchy.sites.length}</strong> {hierarchy.sites.length === 1 ? "sitio" : "sitios"}</span>
      <span><MapPin size={15} aria-hidden="true" /><strong>{hierarchy.points.length}</strong> {hierarchy.points.length === 1 ? "punto de medición" : "puntos de medición"} en {hierarchy.active.siteName}</span>
      <span><Server size={15} aria-hidden="true" /><strong>{hierarchy.gateways.length}</strong> {hierarchy.gateways.length === 1 ? "gateway" : "gateways"} · <strong>{hierarchy.controllers.length}</strong> {hierarchy.controllers.length === 1 ? "controlador" : "controladores"}</span>
    </section>

    <article className="panel module-panel hierarchy-module">
      <div className="module-toolbar">
        <div className="module-tabs" role="tablist" aria-label="Estructura operacional">
          <button role="tab" aria-selected={tab === "structure"} className={tab === "structure" ? "active" : ""} onClick={() => setTab("structure")}><Hierarchy size={16} aria-hidden="true" /> Organización</button>
          <button role="tab" aria-selected={tab === "connections"} className={tab === "connections" ? "active" : ""} onClick={() => setTab("connections")}><PlugConnected size={16} aria-hidden="true" /> Conexiones Modbus</button>
        </div>
        <div className="hierarchy-toolbar-actions">
          <label className="search-field"><Search size={17} aria-hidden="true" /><input value={query} onChange={(event) => { setQuery(event.target.value); pointPage.setPage(1); gatewayPage.setPage(1); controllerPage.setPage(1); }} placeholder="Buscar punto, gateway o controlador…" aria-label="Buscar en la estructura" /></label>
          {availableResources.length > 0 && <button className={showCreate ? "secondary-button" : "primary-button"} onClick={() => setShowCreate((current) => !current)}>{showCreate ? <><X size={16} aria-hidden="true" /> Cancelar</> : <><Plus size={16} aria-hidden="true" /> Agregar elemento</>}</button>}
        </div>
      </div>

      {showCreate && <form className="hierarchy-create-form" onSubmit={createResource}>
        <div className="hierarchy-form-heading"><span className="eyebrow">Alta operacional</span><h3>Agregar a la estructura</h3></div>
        <label><span>Tipo de elemento</span><select value={resource} onChange={(event) => changeResource(event.target.value as Resource)}>{availableResources.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label><span>Código único</span><input required value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder={resource === "client" ? "CLIENTE-01" : resource === "site" ? "SITIO-01" : resource === "point" ? "MCC-01" : resource === "gateway" ? "GW-01" : "CAM5-01"} /></label>
        <label><span>Nombre</span><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Nombre operacional" /></label>
        {resource === "site" && <label><span>Cliente</span><select required value={form.clientId || hierarchy.active.clientId} onChange={(event) => setForm({ ...form, clientId: event.target.value })}>{hierarchy.clients.filter((client) => client.active).map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>}
        {resource === "point" && <><label><span>Tipo de punto</span><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>{(hierarchy.pointTypes ?? [{ key: "switchgear_cabinet", name: "Celda de media tensión", system: "condition" }]).map((type) => <option key={type.key} value={type.key}>{type.name}</option>)}</select></label><label><span>Área</span><input value={form.area} onChange={(event) => setForm({ ...form, area: event.target.value })} placeholder="Sala o área eléctrica" /></label><label><span>Tensión nominal (kV)</span><input type="number" min="0" step="0.1" value={form.voltage} onChange={(event) => setForm({ ...form, voltage: event.target.value })} /></label></>}
        {resource === "gateway" && <label><span>Dirección IP</span><input value={form.ipAddress} onChange={(event) => setForm({ ...form, ipAddress: event.target.value })} placeholder="10.0.0.20" /></label>}
        {resource === "controller" && <><label><span>Punto de medición</span><select required value={form.pointId} onChange={(event) => setForm({ ...form, pointId: event.target.value })}><option value="">Seleccionar…</option>{hierarchy.points.filter((point) => point.active).map((point) => <option key={point.id} value={point.id}>{point.code} · {point.name}</option>)}</select></label><label><span>Gateway</span><select required value={form.gatewayId} onChange={(event) => setForm({ ...form, gatewayId: event.target.value })}><option value="">Seleccionar…</option>{hierarchy.gateways.filter((gateway) => gateway.active).map((gateway) => <option key={gateway.id} value={gateway.id}>{gateway.code} · {gateway.name}</option>)}</select></label><label><span>IP del CAM5</span><input required value={form.host} onChange={(event) => setForm({ ...form, host: event.target.value })} placeholder="192.168.10.42" /></label><label><span>Puerto</span><input type="number" min="1" max="65535" required value={form.port} onChange={(event) => setForm({ ...form, port: event.target.value })} /></label><label><span>Unit ID</span><input type="number" min="1" max="247" required value={form.unitId} onChange={(event) => setForm({ ...form, unitId: event.target.value })} /></label></>}
        <button className="primary-button" type="submit" disabled={saving || (resource === "controller" && (!hierarchy.points.length || !hierarchy.gateways.length))}>{saving ? "Guardando…" : "Registrar"}</button>
      </form>}


      {tab === "structure" && <div className="hierarchy-workspace">
        <nav className="organization-tree" aria-label="Clientes y sitios">
          {hierarchy.clients.map((client) => <section key={client.id} className={client.active ? "" : "inactive-resource"}>
            <div className="organization-client"><span><Factory size={17} /></span><div><strong>{client.name}</strong><small>{client.code}{client.active ? "" : " · Desactivado"}{client.suspendedAt ? " · Suspendido" : ""}</small></div>{canManageClients && <button className="resource-edit-button" onClick={() => openEditor("client", client)} aria-label={`Editar cliente ${client.name}`}><Pencil size={15} /></button>}</div>
            <div className="organization-sites">{hierarchy.sites.filter((site) => site.clientId === client.id).map((site) => <div className={`organization-site-row ${site.active && client.active ? "" : "inactive-resource"}`} key={site.id}><button className={site.id === hierarchy.active.siteId ? "active" : ""} disabled={!site.active || !client.active} onClick={() => onSwitchSite(site.id)}><span><Building2 size={16} /></span><span><strong>{site.name}</strong><small>{!client.active ? "Cliente desactivado" : site.active ? `${site.pointCount} ${site.pointCount === 1 ? "punto" : "puntos"} · ${site.gatewayCount} ${site.gatewayCount === 1 ? "gateway" : "gateways"}` : "Sitio desactivado"}</small></span><ChevronRight size={15} /></button>{canManageClients && <button className="resource-edit-button" onClick={() => openEditor("site", site)} aria-label={`Editar sitio ${site.name}`}><Pencil size={15} /></button>}</div>)}{hierarchy.sites.every((site) => site.clientId !== client.id) && <p>Cliente sin sitios registrados.</p>}</div>
          </section>)}
        </nav>
        <div className="site-inventory">
          <section className="site-identity-card"><span aria-hidden="true"><Building2 size={20} /></span><div><span className="eyebrow">Sitio activo · {activeSite?.code}</span><h2>{hierarchy.active.siteName}</h2><p>{hierarchy.active.clientName} · Tu rol: {activeSite?.roleName}</p></div></section>
          <div className="inventory-columns">
            <section>
              <div className="inventory-heading"><h3><MapPin size={16} aria-hidden="true" /> Puntos de medición</h3><span>{filteredPoints.length}</span></div>
              <div className="operational-card-list">{pointPage.pageItems.map((point) => {
                const linked = hierarchy.controllers.filter((controller) => controller.pointId === point.id);
                return <article key={point.id} className={point.active ? "" : "inactive-resource"}><span className={`operational-state state-${point.state}`}><CircuitBoard size={18} /></span><div><strong>{point.code} · {point.name}</strong><small>{point.area || "Área sin definir"} · {point.nominalVoltageKv ? `${point.nominalVoltageKv} kV` : "Tensión sin definir"}</small><em>{linked.length} controlador{linked.length === 1 ? "" : "es"} asociado{linked.length === 1 ? "" : "s"}</em></div><span className="operational-card-actions"><b>{stateLabel(point.state, point.active)}</b>{canManagePoints && <button className="resource-edit-button" onClick={() => openEditor("point", point)} aria-label={`Editar punto ${point.name}`}><Pencil size={15} /></button>}</span></article>;
              })}{pointPage.pageItems.length === 0 && <TableEmptyState title="No hay puntos de medición" detail="Registra el primer punto para asociar un controlador CAM5." />}</div>
              {pointPage.totalPages > 1 && <Pagination page={pointPage.page} totalPages={pointPage.totalPages} total={filteredPoints.length} pageSize={6} onPageChange={pointPage.setPage} itemLabel="puntos" />}
            </section>
            <section>
              <div className="inventory-heading"><h3><Server size={16} aria-hidden="true" /> Gateways del sitio</h3><span>{filteredGateways.length}</span></div>
              <div className="operational-card-list">{gatewayPage.pageItems.map((gateway) => {
                const linked = hierarchy.controllers.filter((controller) => controller.gatewayId === gateway.id);
                return <article key={gateway.id} className={gateway.active ? "" : "inactive-resource"}><span className={`operational-state state-${gateway.state}`}><Server size={18} /></span><div><strong>{gateway.code} · {gateway.name}</strong><small>{gateway.ipAddress || "IP pendiente"} · {gateway.softwareVersion || "Versión pendiente"}</small><em>{linked.length} punto{linked.length === 1 ? "" : "s"} conectado{linked.length === 1 ? "" : "s"}</em></div><span className="operational-card-actions"><b>{stateLabel(gateway.state, gateway.active)}</b>{canManageConnections && <button className="resource-edit-button" onClick={() => openEditor("gateway", gateway)} aria-label={`Editar gateway ${gateway.name}`}><Pencil size={15} /></button>}</span></article>;
              })}{gatewayPage.pageItems.length === 0 && <TableEmptyState title="No hay gateways" detail="Registra un gateway antes de configurar conexiones Modbus." />}</div>
              {gatewayPage.totalPages > 1 && <Pagination page={gatewayPage.page} totalPages={gatewayPage.totalPages} total={filteredGateways.length} pageSize={6} onPageChange={gatewayPage.setPage} itemLabel="gateways" />}
            </section>
          </div>
        </div>
      </div>}

      {tab === "connections" && <div className="connections-content">
        <p className="connection-explainer-line"><PlugConnected size={15} aria-hidden="true" /><span>Ruta de adquisición:</span><strong>{activeGateway?.code ?? "Sin gateway"} → CAM5 → HoitLive Core</strong><span>· El gateway consulta por Modbus a cada controlador; solo se pueden relacionar equipos del mismo sitio.</span></p>
        <div className="module-table-wrap" role="region" aria-label="Conexiones Modbus" tabIndex={0}><div className="connections-table"><div className="module-table-head"><span>Controlador</span><span>Punto de medición</span><span>Gateway</span><span>Destino Modbus</span><span>Estado</span><span><span className="sr-only">Acciones</span></span></div>{controllerPage.pageItems.map((controller) => {
          const point = hierarchy.points.find((item) => item.id === controller.pointId);
          const gateway = hierarchy.gateways.find((item) => item.id === controller.gatewayId);
          return <div className={`module-table-row ${controller.active ? "" : "inactive-resource"}`} key={controller.id}><span><strong>{controller.code}</strong><small>{controller.model}</small></span><span>{point ? `${point.code} · ${point.name}` : "Punto no disponible"}</span><span>{gateway ? gateway.code : "Gateway no disponible"}</span><span>{controller.protocol === "ble" ? `BLE · ${controller.externalId ?? controller.host}${controller.position ? ` · ${controller.position}` : ""}` : `${controller.host}:${controller.port} · Unit ID ${controller.unitId}${controller.position ? ` · ${controller.position}` : ""}`}</span><span><i className={`connection-status state-${controller.state}`}>{stateLabel(controller.state, controller.active)}</i></span><span>{canManageConnections && <button className="resource-edit-button" onClick={() => openEditor("controller", controller)} aria-label={`Editar controlador ${controller.name}`}><Pencil size={15} /> Editar</button>}</span></div>;
        })}{controllerPage.pageItems.length === 0 && <TableEmptyState title="No hay conexiones Modbus" detail="Asocia un controlador CAM5 a un punto de medición y a un gateway." />}</div></div>
        {controllerPage.totalPages > 1 && <Pagination page={controllerPage.page} totalPages={controllerPage.totalPages} total={filteredControllers.length} pageSize={8} onPageChange={controllerPage.setPage} itemLabel="conexiones" />}
      </div>}
    </article>
    {editor && <div className="resource-editor-backdrop" role="presentation" onMouseDown={() => !editorSaving && setEditor(null)}>
      <section className="resource-editor" role="dialog" aria-modal="true" aria-labelledby="resource-editor-title" onMouseDown={(event) => event.stopPropagation()}>
        <header><div><span className="eyebrow">Administración operacional</span><h2 id="resource-editor-title">Editar {resourceLabels[editor.resource].toLowerCase()}</h2><p>Los cambios se guardan en la base de datos y quedan registrados en auditoría.</p></div><button onClick={() => setEditor(null)} disabled={editorSaving} aria-label="Cerrar editor"><X size={19} /></button></header>
        <form onSubmit={updateResource}>
          <div className="resource-identity"><span>{resourceLabels[editor.resource]}</span><strong>{editor.code}</strong><small>El código es la identidad técnica y no se modifica después de crear el elemento.</small></div>
          <div className="resource-editor-grid">
            <label className="field-wide"><span>Nombre</span><input required minLength={2} value={editor.name} onChange={(event) => setEditor({ ...editor, name: event.target.value })} /></label>
            {editor.resource === "client" && <><label className="field-wide"><span>Razón social</span><input value={editor.legalName} onChange={(event) => setEditor({ ...editor, legalName: event.target.value })} /></label><label><span>RUT / identificación tributaria</span><input value={editor.taxId} onChange={(event) => setEditor({ ...editor, taxId: event.target.value })} /></label><label><span>Correo de contacto</span><input type="email" value={editor.contactEmail} onChange={(event) => setEditor({ ...editor, contactEmail: event.target.value })} /></label></>}
            {editor.resource === "client" && <ClientLogoField key={editor.id} clientId={editor.id} clientName={editor.name} logoUpdatedAt={hierarchy.clients.find((client) => client.id === editor.id)?.logoUpdatedAt ?? null} onChanged={(logoUpdatedAt) => { onClientLogoChanged(editor.id, logoUpdatedAt); void onReload(); }} />}
            {editor.resource === "client" && platformStaff && (() => {
              const client = hierarchy.clients.find((item) => item.id === editor.id);
              return <><ClientLicensesField key={`licenses-${editor.id}-${client?.userLicenseLimit ?? "x"}-${client?.partnerName ?? ""}-${client?.partnerLicenseLimit ?? "x"}`} clientId={editor.id} clientName={editor.name} userLicenseLimit={client?.userLicenseLimit ?? null} partnerName={client?.partnerName ?? null} partnerLicenseLimit={client?.partnerLicenseLimit ?? null} onChanged={() => void onReload()} /><ClientSuspensionField key={`${editor.id}-${client?.suspendedAt ?? "active"}`} clientId={editor.id} clientName={editor.name} suspendedAt={client?.suspendedAt ?? null} suspendedReason={client?.suspendedReason ?? null} onChanged={() => void onReload()} /></>;
            })()}
            {editor.resource === "site" && <><label className="field-wide"><span>Descripción</span><input value={editor.description} onChange={(event) => setEditor({ ...editor, description: event.target.value })} /></label><label className="field-wide"><span>Zona horaria</span><select value={editor.timezone} onChange={(event) => setEditor({ ...editor, timezone: event.target.value })}><option value="America/Santiago">America/Santiago</option><option value="UTC">UTC</option></select></label></>}
            {editor.resource === "point" && <><label><span>Área o sala</span><input value={editor.area} onChange={(event) => setEditor({ ...editor, area: event.target.value })} /></label><label><span>Tensión nominal (kV)</span><input type="number" min="0" step="0.1" value={editor.voltage} onChange={(event) => setEditor({ ...editor, voltage: event.target.value })} /></label></>}
            {editor.resource === "gateway" && <><label><span>Dirección IP</span><input value={editor.ipAddress} onChange={(event) => setEditor({ ...editor, ipAddress: event.target.value })} placeholder="10.0.0.20" /></label><label><span>Número de serie</span><input value={editor.serialNumber} onChange={(event) => setEditor({ ...editor, serialNumber: event.target.value })} /></label></>}
            {editor.resource === "controller" && <label className="field-wide"><span>Posición en el punto</span><input maxLength={80} value={editor.position} placeholder="Puerta, fondo, evaporador…" onChange={(event) => setEditor({ ...editor, position: event.target.value })} /></label>}
            {editor.resource === "controller" && editor.protocol === "ble" && <label className="field-wide"><span>Identificador BLE (MAC)</span><input value={editor.host} readOnly /></label>}
            {editor.resource === "controller" && editor.protocol !== "ble" && <><label className="field-wide"><span>IP o host del CAM5</span><input required value={editor.host} onChange={(event) => setEditor({ ...editor, host: event.target.value })} /></label><label><span>Puerto</span><input required type="number" min="1" max="65535" value={editor.port} onChange={(event) => setEditor({ ...editor, port: event.target.value })} /></label><label><span>Unit ID</span><input required type="number" min="1" max="247" value={editor.unitId} onChange={(event) => setEditor({ ...editor, unitId: event.target.value })} /></label></>}
          </div>
          <label className={`resource-active-toggle ${(editor.resource === "client" && editor.id === hierarchy.active.clientId) || (editor.resource === "site" && editor.id === hierarchy.active.siteId) ? "locked" : ""}`}><input type="checkbox" checked={editor.active} disabled={(editor.resource === "client" && editor.id === hierarchy.active.clientId) || (editor.resource === "site" && editor.id === hierarchy.active.siteId)} onChange={(event) => setEditor({ ...editor, active: event.target.checked })} /><span><strong>Elemento activo</strong><small>{(editor.resource === "client" && editor.id === hierarchy.active.clientId) || (editor.resource === "site" && editor.id === hierarchy.active.siteId) ? "Cambia primero el contexto activo para poder desactivarlo." : editor.active ? "Disponible para operación y adquisición." : "Conserva el histórico, pero queda fuera de operación."}</small></span></label>
          <footer><button type="button" className="danger-button" onClick={requestDelete} disabled={editorSaving || (editor.resource === "site" && editor.id === hierarchy.active.siteId) || (editor.resource === "client" && editor.id === hierarchy.active.clientId)}><Trash size={16} /> Eliminar</button><span /><button type="button" className="secondary-button" onClick={() => setEditor(null)} disabled={editorSaving}>Cancelar</button><button type="submit" className="primary-button" disabled={editorSaving}>{editorSaving ? "Guardando…" : "Guardar cambios"}</button></footer>
        </form>
      </section>
    </div>}
  </>;
}

/** Fecha local (AAAA-MM-DD) para un campo de fecha. */
function localDateInput(iso: string) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
/** Fin del día local de una fecha AAAA-MM-DD, en ISO. */
function endOfLocalDay(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 23, 59, 59).toISOString();
}

function UsersView({ currentUserId, sites, activeSiteId }: { currentUserId: string; sites: PortalSiteScope[]; activeSiteId: string }) {
  const notify = useFeedback();
  const confirm = useConfirm();
  const currentRole = useActiveRole();
  const manageableSites = sites.filter((site) => site.roleKey === "administrator");
  type UserRow = { id: string; displayName: string; email: string; status: "active" | "suspended" | "invited"; mustChangePassword: boolean; lastLoginAt: string | null; createdAt: string; role: { key: "administrator" | "engineer" | "operator" | "viewer"; name: UserRole }; siteIds: string[]; platformStaff?: boolean; licenseKind?: "client" | "partner" | null; clients?: Array<{ id: string; name: string }>; allSites?: boolean; testAccount?: boolean; accessExpiresAt?: string | null };
  type UserResult = PaginationMeta & { items: UserRow[]; summary: { total: number; active: number; administrators: number; invited: number }; licenses?: ClientLicenseUsage | null; canAssignPartnerLicense?: boolean; wholeClientIds?: string[]; scope?: "platform" | "client"; clients?: Array<{ id: string; name: string; userLimit: number | null; userUsed: number; partnerName: string | null; partnerLimit: number | null; partnerUsed: number }> };
  // Un usuario de cliente pertenece a una compañía: se elige el cliente y sus sitios salen de ese cliente.
  const manageableClients = [...new Map(manageableSites.map((site) => [site.clientId, { id: site.clientId, name: site.clientName }])).values()].sort((left, right) => left.name.localeCompare(right.name, "es"));
  const activeClientId = sites.find((site) => site.id === activeSiteId)?.clientId ?? manageableClients[0]?.id ?? "";
  const blankForm = { displayName: "", email: "", password: "", role: "operator" as UserRow["role"]["key"], status: "active" as UserRow["status"], clientId: activeClientId, siteIds: [activeSiteId], allSites: false, licenseKind: "client" as "client" | "partner", platformStaff: false, testAccount: false, expiresOn: "", accessMode: "invite" as "invite" | "password" };
  const [result, setResult] = useState<UserResult | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  // Solo el personal de HOIT ve usuarios de todos los clientes y puede filtrar por cliente.
  const [clientFilter, setClientFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState(blankForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [originalExpiresOn, setOriginalExpiresOn] = useState("");
  // Momento de referencia de la vista (fecha mínima de término y cuentas vencidas).
  const [viewNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (currentRole !== "Administrador") return;
    let active = true;
    const timeout = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "8", status: statusFilter, clientId: clientFilter });
        if (query.trim()) params.set("q", query.trim());
        const data = await portalRequest<UserResult>(`/api/v1/users?${params}`);
        if (active) setResult(data);
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "No fue posible consultar los usuarios.");
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [currentRole, page, query, statusFilter, clientFilter, reload]);

  const openCreate = () => { setEditingId(null); setForm(blankForm); setOriginalExpiresOn(""); setShowForm(true); };
  // Tipo de cuenta (solo HOIT): usuario del cliente, cuenta de prueba de HOIT o personal de HOIT.
  const accountType = form.platformStaff ? "staff" : form.testAccount ? "test" : "client";
  const changeAccountType = (type: "client" | "test" | "staff") => setForm((current) => ({ ...current, platformStaff: type === "staff", testAccount: type === "test", allSites: type === "staff" ? false : current.allSites, expiresOn: type === "test" ? current.expiresOn || localDateInput(new Date(Date.now() + 30 * 86_400_000).toISOString()) : "" }));
  const openEdit = (user: UserRow) => {
    const clientId = sites.find((site) => user.siteIds.includes(site.id))?.clientId ?? user.clients?.find((client) => manageableClients.some((item) => item.id === client.id))?.id ?? activeClientId;
    setEditingId(user.id);
    setForm({ displayName: user.displayName, email: user.email, password: "", role: user.role.key, status: user.status, clientId, siteIds: user.siteIds, allSites: Boolean(user.allSites), licenseKind: user.licenseKind ?? "client", platformStaff: Boolean(user.platformStaff), testAccount: Boolean(user.testAccount), expiresOn: user.accessExpiresAt ? localDateInput(user.accessExpiresAt) : "", accessMode: "password" });
    setOriginalExpiresOn(user.accessExpiresAt ? localDateInput(user.accessExpiresAt) : "");
    setShowForm(true);
  };
  const licenses = result?.licenses ?? null;
  const isStaffActor = Boolean(result?.canAssignPartnerLicense);
  const formClient = result?.clients?.find((client) => client.id === form.clientId) ?? (licenses && licenses.clientId === form.clientId ? { id: licenses.clientId, name: licenses.clientName, ...licenses } : null);
  const canAssignPartner = Boolean(isStaffActor && formClient?.partnerName);
  const formSites = form.platformStaff ? manageableSites : manageableSites.filter((site) => site.clientId === form.clientId);
  const seatLabel = (used: number, limit: number | null) => limit === null ? `${used} en uso · sin límite` : `${used} de ${limit} en uso`;
  // Acceso a todo el cliente (incluye sitios futuros): HOIT o quien administra todos los sitios de ese cliente.
  const canWholeClient = !form.platformStaff && Boolean(result?.wholeClientIds?.includes(form.clientId));
  const wholeClient = canWholeClient && form.allSites;
  const hasSites = wholeClient || form.siteIds.some((siteId) => formSites.some((site) => site.id === siteId));
  const changeClient = (clientId: string) => setForm((current) => ({ ...current, clientId, allSites: false, licenseKind: "client", siteIds: current.siteIds.filter((siteId) => sites.find((site) => site.id === siteId)?.clientId === clientId) }));
  const clientSeatsFull = Boolean(licenses && licenses.userLimit !== null && licenses.userUsed >= licenses.userLimit);
  const partnerSeatsFull = Boolean(licenses && licenses.partnerLimit !== null && licenses.partnerUsed >= licenses.partnerLimit);
  const createBlocked = clientSeatsFull && !(canAssignPartner && !partnerSeatsFull);
  const toggleSite = (siteId: string) => setForm((current) => ({ ...current, siteIds: current.siteIds.includes(siteId) ? current.siteIds.filter((id) => id !== siteId) : [...current.siteIds, siteId] }));
  const submitUser = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const saved = await portalRequest<{ invitation?: { sent: boolean; email: string; error?: string } | null }>(editingId ? `/api/v1/users/${editingId}` : "/api/v1/users", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({ ...form, accessMode: editingId ? undefined : form.accessMode, password: !editingId && form.accessMode === "invite" ? undefined : form.password, expiresOn: undefined, testAccount: isStaffActor ? form.testAccount : undefined, accessExpiresAt: !isStaffActor ? undefined : !form.testAccount ? (originalExpiresOn ? null : undefined) : form.expiresOn === originalExpiresOn ? undefined : form.expiresOn ? endOfLocalDay(form.expiresOn) : null, allSites: wholeClient, clientId: form.platformStaff ? undefined : form.clientId, siteIds: form.siteIds.filter((siteId) => formSites.some((site) => site.id === siteId)), licenseKind: isStaffActor && !form.platformStaff ? form.licenseKind : undefined, platformStaff: isStaffActor && editingId !== currentUserId ? form.platformStaff : undefined }),
      });
      if (saved.invitation) notify(saved.invitation.sent ? `Invitación enviada a ${saved.invitation.email}. Tiene 7 días para crear su contraseña.` : `Usuario creado, pero no se pudo enviar la invitación (${saved.invitation.error ?? "error de correo"}). Usa "Reenviar invitación".`, saved.invitation.sent ? "success" : "warning");
      else notify(editingId ? (form.password ? "Contraseña temporal asignada; el usuario deberá cambiarla al ingresar." : "Usuario actualizado en la base de datos.") : "Usuario creado; deberá cambiar su contraseña temporal al ingresar.");
      setShowForm(false);
      setEditingId(null);
      setForm(blankForm);
      setReload((value) => value + 1);
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible guardar el usuario.", "warning");
    } finally {
      setSaving(false);
    }
  };
  const resendInvitation = async (user: UserRow) => {
    try {
      const response = await portalRequest<{ invitation: { sent: boolean; email: string; error?: string } }>(`/api/v1/users/${user.id}/invitation`, { method: "POST" });
      notify(`Invitación reenviada a ${response.invitation.email}.`);
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible reenviar la invitación.", "warning");
    }
  };
  const deleteUser = (user: UserRow) => confirm({
    title: `Quitar acceso de ${user.displayName}`,
    detail: "Se revocará su acceso al sitio activo. Sus accesos a otros sitios se conservarán y la acción quedará registrada en auditoría.",
    confirmLabel: "Quitar acceso",
    tone: "danger",
    onConfirm: async () => {
      try {
        await portalRequest(`/api/v1/users/${user.id}`, { method: "DELETE" });
        notify(`Se quitó el acceso de ${user.displayName} al sitio activo.`);
        if ((result?.items.length ?? 0) === 1 && page > 1) setPage(page - 1);
        else setReload((value) => value + 1);
      } catch (requestError) {
        notify(requestError instanceof Error ? requestError.message : "No fue posible eliminar el usuario.", "warning");
      }
    },
  });

  if (currentRole !== "Administrador") return <PermissionState area="usuarios y roles" />;

  return (
    <>
      <section className="module-summary-strip" aria-label="Resumen de usuarios"><span><Users size={15} aria-hidden="true" /><strong>{result?.summary.total ?? 0}</strong> usuarios · <strong>{result?.summary.active ?? 0}</strong> activos</span><span><ShieldCheck size={15} aria-hidden="true" /><strong>{result?.summary.administrators ?? 0}</strong> {(result?.summary.administrators ?? 0) === 1 ? "administrador" : "administradores"}</span><span><Mail size={15} aria-hidden="true" /><strong>{result?.summary.invited ?? 0}</strong> {(result?.summary.invited ?? 0) === 1 ? "invitación pendiente" : "invitaciones pendientes"}</span>{licenses && licenses.userLimit !== null && <span className={clientSeatsFull ? "license-full" : undefined} title="Usuarios activos o invitados del cliente. Los suspendidos y el personal de HOIT no ocupan licencia."><Key size={15} aria-hidden="true" />Licencias {licenses.clientName}: <strong>{licenses.userUsed} de {licenses.userLimit}</strong></span>}{licenses?.partnerName && licenses.partnerLimit !== null && <span className={partnerSeatsFull ? "license-full" : undefined}><Key size={15} aria-hidden="true" />{licenses.partnerName}: <strong>{licenses.partnerUsed} de {licenses.partnerLimit}</strong></span>}</section>
      <article className="panel module-panel users-module">
        <div className="module-toolbar"><div><span className="eyebrow">Control de acceso</span><h2>Equipo con acceso al portal</h2></div>{!showForm && <div className="users-create-action">{createBlocked && <small>Se usaron todas las licencias. Suspende o quita un usuario, o solicita más a HOIT.</small>}<button className="primary-button" onClick={openCreate} disabled={createBlocked}><UserPlus size={16} aria-hidden="true" />Crear usuario</button></div>}</div>
        {showForm && <form className="user-editor-form" onSubmit={submitUser}><div><span className="eyebrow">{editingId ? "Editar acceso" : "Nuevo acceso"}</span><h3>{editingId ? "Actualizar usuario" : "Crear usuario"}</h3></div><label><span>Nombre completo</span><input required minLength={3} value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} /></label><label><span>Correo electrónico</span><input type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label><span>Perfil</span><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as UserRow["role"]["key"] })}><option value="administrator">Administrador</option><option value="engineer">Ingeniero</option><option value="operator">Operador</option><option value="viewer">Solo lectura</option></select></label><label><span>Estado</span><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as UserRow["status"] })}><option value="active">Activo</option><option value="suspended">Suspendido</option><option value="invited">Invitado</option></select></label>{isStaffActor && editingId !== currentUserId && <label><span>Tipo de cuenta</span><select value={accountType} onChange={(event) => changeAccountType(event.target.value as "client" | "test" | "staff")}><option value="client">Usuario del cliente</option><option value="test">Cuenta de prueba HOIT</option><option value="staff">Personal HOIT</option></select><small>{accountType === "test" ? "Se comporta como un usuario del cliente, pero no ocupa licencia y el cliente no la ve." : accountType === "staff" ? "Ve todos los clientes, no ocupa licencia y puede entrar a clientes suspendidos." : "Ocupa una licencia del cliente."}</small></label>}{isStaffActor && form.testAccount && <label><span>Acceso hasta</span><input type="date" value={form.expiresOn} min={localDateInput(new Date(viewNow + 86_400_000).toISOString())} onChange={(event) => setForm({ ...form, expiresOn: event.target.value })} /><small>{form.expiresOn ? "Después de esta fecha la cuenta no podrá entrar." : "Sin fecha de término."}</small></label>}{!form.platformStaff && manageableClients.length > 1 && <label><span>Cliente</span><select value={form.clientId} onChange={(event) => changeClient(event.target.value)}>{manageableClients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>}{isStaffActor && !form.platformStaff && !form.testAccount && <label><span>Licencia</span><select value={form.licenseKind} onChange={(event) => setForm({ ...form, licenseKind: event.target.value as typeof form.licenseKind })}><option value="client">Usuario de {formClient?.name ?? "cliente"}{formClient ? ` · ${seatLabel(formClient.userUsed, formClient.userLimit)}` : ""}</option>{canAssignPartner && <option value="partner">Integrador · {formClient?.partnerName} · {seatLabel(formClient?.partnerUsed ?? 0, formClient?.partnerLimit ?? null)}</option>}</select></label>}{!editingId && <div className="user-scope-choice user-access-choice" role="radiogroup" aria-label="Acceso inicial"><label className={form.accessMode === "invite" ? "selected" : ""}><input type="radio" name="user-access" checked={form.accessMode === "invite"} onChange={() => setForm({ ...form, accessMode: "invite" })} /><span><strong>Enviar invitación por correo</strong><small>Recibe un enlace para crear su propia contraseña. Vence en 7 días.</small></span></label><label className={form.accessMode === "password" ? "selected" : ""}><input type="radio" name="user-access" checked={form.accessMode === "password"} onChange={() => setForm({ ...form, accessMode: "password" })} /><span><strong>Contraseña temporal</strong><small>Tú la defines y se la entregas; deberá cambiarla al entrar.</small></span></label></div>}{(editingId || form.accessMode === "password") && <label className="user-password-field"><span>{editingId ? "Nueva contraseña temporal" : "Contraseña temporal"}</span><input type="password" required={!editingId && form.accessMode === "password"} minLength={10} autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Mínimo 10 caracteres" /><small>{editingId ? "Opcional. Si defines una nueva, se cerrarán sus sesiones y deberá cambiarla al ingresar." : "El usuario deberá reemplazarla durante su primer acceso."}</small></label>}<fieldset className="user-site-access"><legend>Sitios autorizados</legend>{canWholeClient && <div className="user-scope-choice" role="radiogroup" aria-label="Alcance del acceso"><label className={wholeClient ? "selected" : ""}><input type="radio" name="user-scope" checked={wholeClient} onChange={() => setForm({ ...form, allSites: true })} /><span><strong>Todo el cliente</strong><small>Todos sus sitios, también los que se creen después. Con perfil Administrador es el administrador del cliente.</small></span></label><label className={!wholeClient ? "selected" : ""}><input type="radio" name="user-scope" checked={!wholeClient} onChange={() => setForm({ ...form, allSites: false })} /><span><strong>Sitios específicos</strong><small>Solo los sitios que marques.</small></span></label></div>}{wholeClient ? <p>Tendrá el perfil {({ administrator: "Administrador", engineer: "Ingeniero", operator: "Operador", viewer: "Solo lectura" } as const)[form.role]} en todos los sitios de {manageableClients.find((client) => client.id === form.clientId)?.name ?? "el cliente"}.</p> : <><p>{form.platformStaff ? "El perfil seleccionado se aplicará en cada sitio donde tienes administración." : `Sitios de ${manageableClients.find((client) => client.id === form.clientId)?.name ?? "el cliente"} a los que tendrá acceso, con el perfil seleccionado.`}</p><div>{formSites.map((site) => <label key={site.id} className={form.siteIds.includes(site.id) ? "selected" : ""}><input type="checkbox" checked={form.siteIds.includes(site.id)} onChange={() => toggleSite(site.id)} /><span><strong>{site.name}</strong><small>{site.clientName} · {site.code}</small></span></label>)}</div>{!hasSites && <small className="field-error">Selecciona al menos un sitio.</small>}</>}</fieldset><div className="user-editor-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancelar</button><button type="submit" className="primary-button" disabled={saving || !hasSites}>{saving ? "Guardando…" : editingId ? "Guardar cambios" : "Crear usuario"}</button></div></form>}
        <div className="user-list-toolbar"><label className="search-field"><Search size={17} aria-hidden="true" /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Buscar por nombre o correo…" aria-label="Buscar usuarios" /></label><label className="status-filter"><span>Estado</span><select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}><option value="all">Todos</option><option value="active">Activos</option><option value="suspended">Suspendidos</option><option value="invited">Invitados</option></select><ChevronDown size={13} /></label>{result?.scope === "platform" && <label className="status-filter"><span>Cliente</span><select value={clientFilter} onChange={(event) => { setClientFilter(event.target.value); setPage(1); }}><option value="all">Todos los clientes</option>{result.clients?.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select><ChevronDown size={13} /></label>}</div>
        {error && <div className="data-error"><AlertTriangle size={18} /><div><strong>No se pudieron cargar los usuarios</strong><p>{error}</p></div></div>}
        {loading && <div className="data-loading"><Refresh className="spin" size={18} /> Consultando usuarios…</div>}
        {!loading && !error && <><div className="module-table-wrap"><div className="users-table"><div className="module-table-head"><span>Usuario</span><span>Rol</span><span>{result?.scope === "platform" ? "Cliente · sitios" : "Sitios"}</span><span>Estado</span><span>Último acceso</span><span>Acciones</span></div>{result?.items.map((user) => <div className="module-table-row" key={user.id}><span className="user-identity"><b>{user.displayName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</b><span><strong>{user.displayName}{user.id === currentUserId ? " · Tú" : ""}</strong><small>{user.email}</small></span></span><span className="user-role-cell"><i className="role-chip">{user.allSites && user.role.key === "administrator" ? "Administrador de cliente" : user.role.name}</i>{user.platformStaff ? <small>HOIT · sin licencia</small> : user.testAccount ? <small className={user.accessExpiresAt && new Date(user.accessExpiresAt).getTime() <= viewNow ? "license-missing" : undefined}>Prueba HOIT · {user.accessExpiresAt ? new Date(user.accessExpiresAt).getTime() <= viewNow ? "vencida" : `hasta ${new Date(user.accessExpiresAt).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" })}` : "sin término"}</small> : user.licenseKind === "partner" && licenses?.partnerName ? <small>{licenses.partnerName}</small> : user.licenseKind === null ? <small className="license-missing" title="No tiene asignación a un cliente. Edita y guarda el usuario con al menos un sitio para asignarle una licencia.">Sin licencia asignada</small> : null}</span><span className="user-sites-cell"><i className="site-count-chip" title={sites.filter((site) => user.siteIds.includes(site.id)).map((site) => site.name).join(", ") || undefined}>{user.allSites ? "Todo el cliente" : `${user.siteIds.length} ${user.siteIds.length === 1 ? "sitio" : "sitios"}`}</i>{result?.scope === "platform" && <small>{user.platformStaff ? "Personal HOIT" : user.clients?.map((client) => client.name).join(", ") || "Sin cliente"}</small>}</span><span className="user-security-state"><i className={`user-status status-${user.status}`}>{user.status === "active" ? "Activo" : user.status === "suspended" ? "Suspendido" : "Invitado"}</i>{user.mustChangePassword && <small title="Debe reemplazar su contraseña temporal en el próximo ingreso">Contraseña temporal</small>}</span><span>{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Nunca ingresó"}</span><span className="row-actions">{user.status === "invited" && <button className="ghost-button" onClick={() => void resendInvitation(user)} title="Enviar de nuevo el enlace para crear la contraseña"><Mail size={14} /> Reenviar</button>}<button className="ghost-button" onClick={() => openEdit(user)}><Pencil size={14} /> Editar</button><button className="icon-danger-button" disabled={user.id === currentUserId || !user.siteIds.includes(activeSiteId)} title={user.siteIds.includes(activeSiteId) ? undefined : "No tiene acceso al sitio activo"} onClick={() => deleteUser(user)} aria-label={`Quitar acceso de ${user.displayName} al sitio activo`}><Trash size={15} /></button></span></div>)}{result?.items.length === 0 && <TableEmptyState title="No hay usuarios con estos filtros" detail="Cambia la búsqueda o crea un nuevo acceso." />}</div></div>{result && <Pagination page={result.page} totalPages={result.totalPages} total={result.total} pageSize={result.pageSize} onPageChange={setPage} itemLabel="usuarios" />}</>}
        <div className="role-matrix"><div><span className="eyebrow">Matriz de permisos</span><h3>Alcance de cada rol</h3></div><div className="role-matrix-grid"><span><strong>Administrador</strong><small>Configuración, usuarios y operación completa</small></span><span><strong>Ingeniero</strong><small>Diagnóstico, umbrales y reportes</small></span><span><strong>Operador</strong><small>Supervisión y reconocimiento de alarmas</small></span><span><strong>Solo lectura</strong><small>Consulta sin capacidad de modificación</small></span></div></div>
      </article>
    </>
  );
}

function NotificationsView({ canWrite }: { canWrite: boolean }) {
  const notify = useFeedback();
  const confirm = useConfirm();
  return <DatabaseNotificationsView canWrite={canWrite} notify={notify} confirm={confirm} />;
}
function AuthFrame({ children }: { children: React.ReactNode }) {
  return <main className="login-shell">
    <section className="login-brand-panel" aria-label="HoitLive Core">
      <header className="login-brand-identity"><span className="login-brand-mark"><Zap size={25} strokeWidth={2.3} /></span><span><strong>HoitLive</strong><b>Core</b></span></header>
      <div className="login-brand-message"><span className="login-product-label"><i /> Plataforma de monitoreo de condición</span><h1>Visibilidad operacional para activos críticos.</h1><p>Información confiable para supervisar, diagnosticar y actuar con oportunidad.</p></div>
      <footer className="login-brand-footer"><span>HoitLive Core</span><small>Industrial condition intelligence</small></footer>
    </section>
    <section className="login-form-panel"><div className="login-card">
      <div className="login-mobile-brand"><span className="login-brand-mark"><Zap size={21} strokeWidth={2.3} /></span><span><strong>HoitLive</strong><b>Core</b></span></div>
      {children}
      <div className="login-assurance"><ShieldCheck size={16} /><span>Conexión cifrada y sesión protegida</span></div>
      <small className="login-product-meta">HoitLive Core · Monitoreo de condición eléctrica</small>
    </div></section>
  </main>;
}

function LoginScreen({ checking, notice, onAuthenticated }: { checking: boolean; notice?: LoginNotice | null; onAuthenticated: (user: PortalSessionUser) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await portalRequest<{ user: PortalSessionUser }>("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      onAuthenticated(response.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No fue posible iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  };

  const requestRecovery = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await portalRequest<{ message: string }>("/api/v1/auth/password-reset/request", { method: "POST", body: JSON.stringify({ email }) });
      setRecoveryMessage(response.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No fue posible procesar la solicitud.");
    } finally {
      setSubmitting(false);
    }
  };

  return <AuthFrame>
        <header className="login-card-header"><span className="login-security-icon">{recovery ? <Key size={21} /> : <ShieldCheck size={21} />}</span><span className="eyebrow">{recovery ? "Recuperación de acceso" : "Acceso a la plataforma"}</span><h2>{checking ? "Validando tu sesión" : recovery ? "Recuperar contraseña" : "Bienvenido"}</h2><p>{checking ? "Estamos comprobando tus credenciales de acceso." : recovery ? "Te enviaremos un enlace seguro para crear una nueva contraseña." : "Ingresa con las credenciales asignadas por tu organización."}</p></header>
        {notice && !checking && !recovery && <div className={`password-reset-success login-auth-notice ${notice.tone === "warning" ? "login-session-notice" : ""}`} role="status">{notice.tone === "warning" ? <AlertTriangle size={22} /> : <CheckCircle2 size={22} />}<span><strong>{notice.title}</strong><small>{notice.message}</small></span></div>}
        {checking ? <div className="login-checking"><Refresh className="spin" size={19} /><span><strong>Verificando acceso</strong><small>Esto tomará solo un momento.</small></span></div> : recoveryMessage ? <div className="password-reset-success"><CheckCircle2 size={22} /><span><strong>Revisa tu correo</strong><small>{recoveryMessage}</small></span><button type="button" className="login-link-button" onClick={() => { setRecovery(false); setRecoveryMessage(""); }}>Volver a iniciar sesión</button></div> : recovery ? <form onSubmit={requestRecovery}>
          <label htmlFor="recovery-email"><span>Correo electrónico</span><div className="login-input-wrap"><Mail size={18} /><input id="recovery-email" type="email" inputMode="email" autoCapitalize="none" autoComplete="email" required autoFocus value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nombre@empresa.cl" /></div></label>
          {error && <div className="login-error" role="alert"><AlertTriangle size={17} /><span><strong>No pudimos procesar la solicitud</strong><small>{error}</small></span></div>}
          <button className="login-submit" type="submit" disabled={submitting}>{submitting ? <><Refresh className="spin" size={18} /> Enviando…</> : <>Enviar enlace seguro <ChevronRight size={18} /></>}</button>
          <button type="button" className="login-link-button" onClick={() => { setRecovery(false); setError(""); }}>Volver a iniciar sesión</button>
        </form> : <form onSubmit={login}>
          <label htmlFor="login-email"><span>Correo electrónico</span><div className="login-input-wrap"><Mail size={18} /><input id="login-email" type="email" inputMode="email" autoCapitalize="none" autoComplete="username" required autoFocus value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nombre@empresa.cl" /></div></label>
          <label htmlFor="login-password"><span className="password-label-row"><span>Contraseña</span><button type="button" onClick={() => { setRecovery(true); setError(""); }}>¿Olvidaste tu contraseña?</button></span><div className="login-input-wrap"><Key size={18} /><input id="login-password" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Ingresa tu contraseña" aria-describedby={error ? "login-error" : undefined} /><button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
          {error && <div className="login-error" id="login-error" role="alert"><AlertTriangle size={17} /><span><strong>No pudimos iniciar sesión</strong><small>{error}</small></span></div>}
          <button className="login-submit" type="submit" disabled={submitting}>{submitting ? <><Refresh className="spin" size={18} /> Verificando acceso…</> : <>Iniciar sesión <ChevronRight size={18} /></>}</button>
        </form>}
  </AuthFrame>;
}

function PasswordResetScreen({ token, mode = "reset", onComplete }: { token: string; mode?: "reset" | "invite"; onComplete: () => void }) {
  const invite = mode === "invite";
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setSubmitting(true); setError("");
    try {
      await portalRequest(invite ? "/api/v1/auth/invitation/accept" : "/api/v1/auth/password-reset/confirm", { method: "POST", body: JSON.stringify({ token, newPassword, confirmation }) });
      setComplete(true);
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "No fue posible cambiar la contraseña."); }
    finally { setSubmitting(false); }
  };
  return <AuthFrame>
    <header className="login-card-header"><span className="login-security-icon"><Key size={21} /></span><span className="eyebrow">{invite ? "Invitación" : "Recuperación de acceso"}</span><h2>{complete ? (invite ? "Cuenta activada" : "Contraseña actualizada") : (invite ? "Crea tu contraseña" : "Crea una nueva contraseña")}</h2><p>{complete ? (invite ? "Tu cuenta quedó activa. Ya puedes entrar al portal." : "El enlace ya fue utilizado y todas las sesiones anteriores fueron cerradas.") : (invite ? "Te dieron acceso a HoitLive Core. Define la contraseña con la que vas a entrar." : "Define una contraseña diferente a la anterior para recuperar tu cuenta.")}</p></header>
    {complete ? <div className="password-reset-success"><CheckCircle2 size={22} /><span><strong>{invite ? "Bienvenido" : "Acceso recuperado"}</strong><small>Ya puedes ingresar con tu {invite ? "" : "nueva "}contraseña.</small></span><button type="button" className="login-submit" onClick={onComplete}>Ir al inicio de sesión <ChevronRight size={18} /></button></div> : <form onSubmit={submit}>
      <label><span>Nueva contraseña</span><div className="login-input-wrap"><Key size={18} /><input type={showPassword ? "text" : "password"} minLength={10} autoComplete="new-password" required autoFocus value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="Mínimo 10 caracteres" /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar contraseñas" : "Mostrar contraseñas"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
      <label><span>Confirmar contraseña</span><div className="login-input-wrap"><Key size={18} /><input type={showPassword ? "text" : "password"} minLength={10} autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Repite la nueva contraseña" /></div></label>
      <small className="password-policy-note"><ShieldCheck size={15} /> {invite ? "Usa al menos 10 caracteres." : "Usa al menos 10 caracteres y no reutilices tu contraseña anterior."}</small>
      {error && <div className="login-error" role="alert"><AlertTriangle size={17} /><span><strong>No pudimos actualizarla</strong><small>{error}</small></span></div>}
      <button className="login-submit" type="submit" disabled={submitting}>{submitting ? <><Refresh className="spin" size={18} /> {invite ? "Activando…" : "Actualizando…"}</> : <>{invite ? "Crear contraseña y activar" : "Guardar nueva contraseña"} <ChevronRight size={18} /></>}</button>
    </form>}
  </AuthFrame>;
}

function RequiredPasswordChangeScreen({ user, onCompleted, onSessionExpired, onLogout }: { user: PortalSessionUser; onCompleted: (message: string) => void; onSessionExpired: (message: string) => void; onLogout: () => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setSubmitting(true); setError("");
    try {
      const response = await portalRequest<{ message: string }>("/api/v1/auth/change-required-password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword, confirmation }) });
      onCompleted(response.message);
    } catch (requestError) {
      if (requestError instanceof PortalRequestError && requestError.status === 401) {
        onSessionExpired("Tu sesión dejó de ser válida. Inicia sesión nuevamente para continuar.");
        return;
      }
      setError(requestError instanceof Error ? requestError.message : "No fue posible cambiar la contraseña.");
    }
    finally { setSubmitting(false); }
  };
  return <AuthFrame>
    <header className="login-card-header"><span className="login-security-icon"><ShieldCheck size={21} /></span><span className="eyebrow">Primer acceso protegido</span><h2>Cambia tu contraseña</h2><p>La contraseña asignada es temporal. Debes reemplazarla antes de entrar al portal.</p></header>
    <div className="required-password-user"><span>{user.displayName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><div><strong>{user.displayName}</strong><small>{user.email}</small></div></div>
    <form onSubmit={submit}>
      <label><span>Contraseña temporal</span><div className="login-input-wrap"><Key size={18} /><input type={showPassword ? "text" : "password"} autoComplete="current-password" required autoFocus value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="Contraseña entregada por el administrador" /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar contraseñas" : "Mostrar contraseñas"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
      <label><span>Nueva contraseña</span><div className="login-input-wrap"><Key size={18} /><input type={showPassword ? "text" : "password"} minLength={10} autoComplete="new-password" required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="Mínimo 10 caracteres" /></div></label>
      <label><span>Confirmar nueva contraseña</span><div className="login-input-wrap"><Key size={18} /><input type={showPassword ? "text" : "password"} minLength={10} autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Repite la nueva contraseña" /></div></label>
      <small className="password-policy-note"><ShieldCheck size={15} /> Al guardar, se cerrará cualquier otra sesión de esta cuenta.</small>
      {error && <div className="login-error" role="alert"><AlertTriangle size={17} /><span><strong>No pudimos completar el cambio</strong><small>{error}</small></span></div>}
      <button className="login-submit" type="submit" disabled={submitting}>{submitting ? <><Refresh className="spin" size={18} /> Protegiendo cuenta…</> : <>Cambiar y continuar <ChevronRight size={18} /></>}</button>
      <button type="button" className="login-link-button" onClick={onLogout}>Cerrar sesión</button>
    </form>
  </AuthFrame>;
}

export default function Home() {
  const [telemetryState, setTelemetryState] = useState<PortalTelemetryState>({ status: "loading", data: null });
  const sensors = useSensorData(telemetryState);
  const activeSensorRouteKey = sensors.filter((sensor) => sensor.enabled).map((sensor) => sensor.id).join(",");
  const [view, setView] = useState<View>("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light");
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    // Preferencia de este navegador (cookie de un año): no viaja a otros equipos ni se guarda en la base.
    document.cookie = `hoit-theme=${next}; path=/; max-age=31536000; SameSite=Lax; Secure`;
    window.dispatchEvent(new Event("hoit-theme"));
  };
  const [period, setPeriod] = useState("24 h");
  const [trendSensorId, setTrendSensorId] = useState("");
  const [trendWindow, setTrendWindow] = useState<TrendWindow | null>(null);
  const [alarmSummary, setAlarmSummary] = useState({ critical: 0, warning: 0 });
  const [alarmPreview, setAlarmPreview] = useState<PortalAlarm[]>([]);
  const [systemMode, setSystemMode] = useState<SystemMode>("loading");
  const [telemetryRefreshKey, setTelemetryRefreshKey] = useState(0);
  const [sessionUser, setSessionUser] = useState<PortalSessionUser | null>(null);
  const [hierarchy, setHierarchy] = useState<PortalHierarchy | null>(null);
  const [hierarchyLoading, setHierarchyLoading] = useState(false);
  const [activePointId, setActivePointId] = useState("");
  const [authState, setAuthState] = useState<"checking" | "authenticated" | "anonymous">("checking");
  const [passwordResetToken, setPasswordResetToken] = useState("");
  const [passwordTokenMode, setPasswordTokenMode] = useState<"reset" | "invite">("reset");
  const [loginNotice, setLoginNotice] = useState<LoginNotice | null>(null);
  const [notice, setNotice] = useState<{ id: number; message: string; tone: NoticeTone } | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const noticeTimer = useRef<number | null>(null);
  // Vista de partida al entrar sin ?view=, al iniciar sesión o al cambiar de cliente: un cliente con
  // varios sitios parte por la vista del cliente; un sitio con varios puntos, por la vista del sitio.
  const routeHadView = useRef<boolean | null>(null);
  const applyDefaultView = (data: PortalHierarchy) => {
    if (routeHadView.current !== false) return;
    routeHadView.current = true;
    const clientSites = data.sites.filter((site) => site.active && site.clientId === data.active.clientId).length;
    const next: View | null = clientSites > 1 ? "client" : data.points.filter((point) => point.active).length > 1 ? "site" : null;
    // Sin vista propia (un sitio, un punto): no se queda en la vista del cliente, que ya no aparece en el menú.
    const target = next ?? (new URLSearchParams(window.location.search).get("view") === "client" ? "overview" : null);
    if (!target) return;
    setView(target);
    const url = new URL(window.location.href);
    url.searchParams.set("view", target);
    window.history.replaceState({}, "", url);
  };

  const notify = (message: string, tone: NoticeTone = "success") => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    setNotice({ id: Date.now(), message, tone });
    noticeTimer.current = window.setTimeout(() => setNotice(null), 3200);
  };

  useEffect(() => () => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
  }, []);

  // Sesión vencida o revocada: cualquier respuesta 401 de la API (de cualquier vista) devuelve al login.
  // Al volver a la pestaña también se comprueba, para no mostrar datos de una sesión que ya terminó.
  const authStateRef = useRef(authState);
  useEffect(() => { authStateRef.current = authState; }, [authState]);
  useEffect(() => {
    const expire = () => {
      if (authStateRef.current !== "authenticated") return;
      authStateRef.current = "anonymous";
      setSessionUser(null);
      setHierarchy(null);
      setMenuOpen(false);
      setLoginNotice({ title: "Sesión finalizada", message: "Tu sesión expiró. Ingresa nuevamente para continuar.", tone: "warning" });
      setAuthState("anonymous");
    };
    const originalFetch = window.fetch;
    const patchedFetch: typeof window.fetch = async (input, init) => {
      const response = await originalFetch(input, init);
      if (response.status === 401 && isSessionBoundRequest(input)) expire();
      return response;
    };
    window.fetch = patchedFetch;
    const check = () => {
      if (document.visibilityState !== "visible" || authStateRef.current !== "authenticated") return;
      void originalFetch("/api/v1/auth/session", { credentials: "include", cache: "no-store" }).then((response) => { if (response.status === 401) expire(); }).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 60_000);
    return () => {
      if (window.fetch === patchedFetch) window.fetch = originalFetch;
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const route = new URL(window.location.href);
    const resetToken = new URLSearchParams(route.hash.replace(/^#/, "")).get("token");
    const action = route.searchParams.get("action");
    if ((action === "reset-password" || action === "accept-invite") && resetToken) {
      window.queueMicrotask(() => { setPasswordTokenMode(action === "accept-invite" ? "invite" : "reset"); setPasswordResetToken(resetToken); setAuthState("anonymous"); });
      return;
    }
    let active = true;
    portalRequest<{ user: PortalSessionUser }>("/api/v1/auth/session")
      .then(async (response) => {
        if (!active) return;
        setSessionUser(response.user);
        setAuthState("authenticated");
        if (response.user.mustChangePassword) return;
        setHierarchyLoading(true);
        try {
          const data = await portalRequest<PortalHierarchy>("/api/v1/hierarchy");
          if (active) {
            setHierarchy(data);
            setActivePointId(data.points.find((point) => point.active)?.id ?? "");
            applyDefaultView(data);
          }
        } catch {
          if (active) setHierarchy(null);
        } finally {
          if (active) setHierarchyLoading(false);
        }
      })
      .catch(() => { if (active) setAuthState("anonymous"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (authState !== "authenticated" || !hierarchy) return;
    const pointId = activePointId || hierarchy.points[0]?.id;
    if (!pointId) return;
    let active = true;
    let hasVerifiedTelemetry = false;
    const refresh = async () => {
      try {
        const data = await portalRequest<PortalLiveTelemetry>(`/api/v1/telemetry/latest?pointId=${encodeURIComponent(pointId)}`);
        if (!active) return;
        hasVerifiedTelemetry = true;
        setTelemetryState({ status: "ready", data });
        const enabled = data.items.filter((item) => item.enabled);
        const hasReadings = enabled.some((item) => item.recordedAt !== null);
        const allStale = hasReadings && enabled.every((item) => item.quality === "stale" || item.quality === "bad");
        setSystemMode(data.gateway?.state !== "online" ? "offline" : !hasReadings ? "waiting" : allStale ? "stale" : "normal");
      } catch {
        if (!active) return;
        setTelemetryState((current) => ({ status: "error", data: current.data }));
        setSystemMode(hasVerifiedTelemetry ? "stale" : "error");
      }
    };
    void refresh();
    // Las variables llegan cada minuto: 10 s basta para verlas al día sin cargar la base.
    const stop = pollWhileVisible(() => void refresh(), 10_000);
    return () => { active = false; stop(); };
  }, [activePointId, authState, hierarchy, telemetryRefreshKey]);

  useEffect(() => {
    if (authState !== "authenticated" || !hierarchy) return;
    const pointId = activePointId || hierarchy.points.find((point) => point.active)?.id;
    if (!pointId) return;
    let active = true;
    const refresh = async () => {
      try {
        const params = new URLSearchParams({ assetId: pointId, status: "active", page: "1", pageSize: "100" });
        const data = await portalRequest<{ items: PortalAlarm[]; summary: { critical: number; warning: number } }>(`/api/v1/alarms?${params}`);
        if (!active) return;
        setAlarmPreview(data.items);
        setAlarmSummary({ critical: data.summary.critical, warning: data.summary.warning });
      } catch {
        if (active) setAlarmPreview([]);
      }
    };
    void refresh();
    const stop = pollWhileVisible(() => void refresh(), 30_000);
    return () => { active = false; stop(); };
  }, [activePointId, authState, hierarchy]);

  const loadHierarchy = async () => {
    setHierarchyLoading(true);
    try {
      const data = await portalRequest<PortalHierarchy>("/api/v1/hierarchy");
      setHierarchy(data);
      setActivePointId((current) => data.points.some((point) => point.id === current && point.active) ? current : data.points.find((point) => point.active)?.id ?? "");
      applyDefaultView(data);
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible cargar la estructura operacional.", "warning");
    } finally {
      setHierarchyLoading(false);
    }
  };

  useEffect(() => {
    const activeSensorIds = new Set(activeSensorRouteKey.split(","));
    const applyRoute = () => {
      const params = new URLSearchParams(window.location.search);
      const nextView = params.get("view");
      if (nextView && Object.prototype.hasOwnProperty.call(viewTitles, nextView)) setView(nextView as View);
      const channel = params.get("channel");
      if (channel && activeSensorIds.has(channel)) setTrendSensorId(channel);
      const routeFrom = params.get("from");
      const routeTo = params.get("to");
      if (nextView === "trends" && routeFrom && routeTo) {
        const fromDate = new Date(routeFrom);
        const toDate = new Date(Math.min(new Date(routeTo).getTime(), Date.now()));
        if (Number.isFinite(fromDate.getTime()) && Number.isFinite(toDate.getTime()) && fromDate < toDate) {
          setTrendWindow({ from: fromDate.toISOString(), to: toDate.toISOString() });
          setPeriod("Personalizado");
        }
      } else if (nextView === "trends") {
        setTrendWindow(null);
        setPeriod("24 h");
      }
    };
    if (routeHadView.current === null) routeHadView.current = new URLSearchParams(window.location.search).has("view");
    if (!new URLSearchParams(window.location.search).has("view")) {
      const url = new URL(window.location.href);
      url.searchParams.set("view", "overview");
      window.history.replaceState({}, "", url);
    }
    applyRoute();
    window.addEventListener("popstate", applyRoute);
    return () => window.removeEventListener("popstate", applyRoute);
  }, [activeSensorRouteKey]);

  const navigate = (next: View, parameters?: Record<string, string>) => {
    setView(next);
    setMenuOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    url.searchParams.delete("channel");
    url.searchParams.delete("record");
    url.searchParams.delete("from");
    url.searchParams.delete("to");
    Object.entries(parameters ?? {}).forEach(([key, value]) => url.searchParams.set(key, value));
    window.history.pushState({}, "", url);
  };
  const openChannelTrend = (id: string) => { setTrendWindow(null); setPeriod("24 h"); setTrendSensorId(id); navigate("trends", { channel: id }); };
  const openTrendRange = (id: string, from: string, to: string) => {
    const fromTime = new Date(from).getTime();
    const toTime = Math.min(Date.now(), new Date(to).getTime());
    const range = { from: new Date(Math.min(fromTime, toTime - 60_000)).toISOString(), to: new Date(toTime).toISOString() };
    setTrendSensorId(id);
    setTrendWindow(range);
    setPeriod("Personalizado");
    navigate("trends", { channel: id, ...range });
  };
  const openAlarmTrend = (id: string, openedAt: string) => {
    const eventTime = new Date(openedAt).getTime();
    openTrendRange(id, new Date(eventTime - 12 * 3600_000).toISOString(), new Date(Math.min(Date.now(), eventTime + 12 * 3600_000)).toISOString());
  };
  const selectTrendChannel = (id: string) => {
    setTrendSensorId(id);
    const url = new URL(window.location.href);
    url.searchParams.set("view", "trends");
    url.searchParams.set("channel", id);
    window.history.replaceState({}, "", url);
  };
  const acknowledge = (id: string) => {
    void portalRequest(`/api/v1/alarms/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ action: "acknowledge" }) })
      .then(() => {
        setAlarmPreview((current) => current.map((alarm) => alarm.id === id ? { ...alarm, status: "acknowledged" } : alarm));
        notify("Alarma reconocida y registrada en la trazabilidad.");
      })
      .catch((requestError) => notify(requestError instanceof Error ? requestError.message : "No fue posible reconocer la alarma.", "warning"));
  };
  const exportCsv = () => {
    const rows = ["canal,tipo,ubicacion,valor,unidad,estado", ...sensors.filter((sensor) => sensor.enabled).map((sensor) => [sensor.id, sensor.type, sensor.zone, sensor.value, sensor.unit, sensor.state].join(","))];
    const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "cam5-telemetria.csv"; anchor.click(); URL.revokeObjectURL(url);
    notify("Telemetría exportada correctamente.", "info");
  };
  const logout = async () => {
    authStateRef.current = "anonymous";
    setMenuOpen(false);
    try { await portalRequest("/api/v1/auth/logout", { method: "POST" }); }
    finally { setSessionUser(null); setHierarchy(null); setAuthState("anonymous"); }
  };

  const switchSite = async (siteId: string) => {
    if (siteId === sessionUser?.siteId) return;
    try {
      const response = await portalRequest<{ user: PortalSessionUser }>("/api/v1/auth/context", { method: "PATCH", body: JSON.stringify({ siteId }) });
      // Se descarta todo lo del sitio anterior antes de cargar el nuevo: sin jerarquía no se consultan
      // puntos del otro cliente, y las vistas se vuelven a montar con el nuevo contexto (key = siteId).
      setHierarchy(null);
      setSessionUser(response.user);
      setTelemetryState({ status: "loading", data: null });
      setSystemMode("loading");
      setAlarmPreview([]);
      setAlarmSummary({ critical: 0, warning: 0 });
      setActivePointId("");
      setMenuOpen(false);
      await loadHierarchy();
      notify(`Contexto cambiado a ${response.user.siteName}.`, "info");
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible cambiar de sitio.", "warning");
    }
  };

  // Desde la vista del cliente: cambia al sitio (si hace falta) y abre su vista o el punto.
  const openClientSite = async (siteId: string) => {
    await switchSite(siteId);
    navigate("site");
  };
  const openClientPoint = async (siteId: string, pointId: string) => {
    await switchSite(siteId);
    setTelemetryState({ status: "loading", data: null });
    setSystemMode("loading");
    setActivePointId(pointId);
    navigate("overview");
  };

  if (passwordResetToken) return <PasswordResetScreen token={passwordResetToken} mode={passwordTokenMode} onComplete={() => {
    const url = new URL(window.location.href); url.searchParams.delete("action"); url.hash = ""; window.history.replaceState({}, "", url);
    setPasswordResetToken(""); setSessionUser(null); setAuthState("anonymous");
  }} />;
  if (authState !== "authenticated" || !sessionUser) return <LoginScreen checking={authState === "checking"} notice={loginNotice} onAuthenticated={(user) => {
    setLoginNotice(null); setHierarchy(null); setSessionUser(user); setAuthState("authenticated");
    // Cada inicio de sesión parte por la vista de partida, aunque la URL traiga la vista de la sesión anterior.
    routeHadView.current = false;
    if (!user.mustChangePassword) void loadHierarchy();
  }} />;
  if (sessionUser.mustChangePassword) return <RequiredPasswordChangeScreen
    user={sessionUser}
    onCompleted={(message) => { setHierarchy(null); setSessionUser(null); setLoginNotice({ title: "Contraseña actualizada", message, tone: "success" }); setAuthState("anonymous"); }}
    onSessionExpired={(message) => { setHierarchy(null); setSessionUser(null); setLoginNotice({ title: "Sesión finalizada", message, tone: "warning" }); setAuthState("anonymous"); }}
    onLogout={() => void logout()}
  />;
  const activeRole = sessionUser.roleName;
  const activePoint = hierarchy?.points.find((point) => point.id === activePointId && point.active) ?? hierarchy?.points.find((point) => point.active);
  // Puntos de frío, energía o respaldo usan su propio detalle; las pestañas del CAM5 solo aplican a celdas.
  const activePointSystem = hierarchy?.pointTypes?.find((type) => type.key === activePoint?.type)?.system ?? "condition";
  const isConditionPoint = activePointSystem === "condition";
  const visiblePointTabs = isConditionPoint ? pointTabs : pointTabs.filter((tab) => tab.id !== "cabinet" && tab.id !== "diagnostics" && tab.id !== "commissioning");
  const activeGateway = hierarchy?.gateways.find((gateway) => gateway.active);
  const gatewayState = telemetryState.data?.gateway?.state;
  const gatewayCode = telemetryState.data?.gateway?.code ?? activeGateway?.code;
  const acquisitionMode = telemetryState.status === "loading" ? "loading" : telemetryState.status === "error" ? "unknown" : gatewayState === "online" ? "normal" : "offline";
  const acquisitionDetail = acquisitionMode === "loading" ? `${gatewayCode ?? "Gateway"} · verificando estado` : acquisitionMode === "unknown" ? `${gatewayCode ?? "Gateway"} · consulta no disponible` : gatewayCode ? `${gatewayCode} · ${gatewayState === "online" ? "en línea" : "sin telemetría"}` : "Gateway no configurado";
  // Un solo estado en la barra superior: distingue el gateway de los equipos de medición, para no
  // mostrar "en línea" mientras los puntos no entregan datos.
  const siteStatus = acquisitionMode === "loading" || systemMode === "loading"
    ? { tone: "loading", title: "Sincronizando", detail: acquisitionDetail }
    : acquisitionMode === "unknown" || systemMode === "error"
      ? { tone: "unknown", title: "Estado no verificado", detail: "La consulta al servidor falló." }
      : acquisitionMode === "offline"
        ? { tone: "offline", title: "Gateway sin comunicación", detail: acquisitionDetail }
        : systemMode === "stale"
          ? { tone: "stale", title: "Sin datos recientes", detail: `${gatewayCode ?? "Gateway"} en línea; los equipos de medición no entregan lecturas vigentes.` }
          : systemMode === "waiting"
            ? { tone: "stale", title: "Esperando lecturas", detail: `${gatewayCode ?? "Gateway"} en línea; aún no llegan mediciones.` }
            : { tone: "normal", title: "En línea", detail: acquisitionDetail };
  const activeAlertCount = alarmSummary.critical + alarmSummary.warning;
  const isPointView = pointViews.includes(view);
  const isActiveNav = (id: View) => view === id || (id === "overview" && isPointView);
  const pointStatus = systemMode === "offline" ? { tone: "critical", label: "Gateway sin comunicación" }
    : systemMode === "stale" ? { tone: "offline", label: "Sin datos recientes" }
      : systemMode === "waiting" ? { tone: "offline", label: "Esperando lecturas" }
        : systemMode === "loading" ? { tone: "offline", label: "Cargando" }
          : alarmSummary.critical ? { tone: "critical", label: "Crítico" }
            : alarmSummary.warning ? { tone: "warning", label: "Advertencia" }
              // Cámara fuera de rango aún dentro de su tolerancia: todavía no hay alarma, pero se informa.
              : !isConditionPoint && activePoint?.state === "warning" ? { tone: "warning", label: "Fuera de rango" }
                : { tone: "normal", label: "Normal" };
  const pointMeta = [isConditionPoint ? telemetryState.data?.device?.code : activePoint?.type ? hierarchy?.pointTypes?.find((type) => type.key === activePoint.type)?.name : null, activePoint?.nominalVoltageKv ? `${activePoint.nominalVoltageKv} kV` : null, gatewayCode ? `Gateway ${gatewayCode}` : null, activePoint?.area].filter(Boolean).join(" · ");
  const systemMessage = systemMode === "loading"
    ? { title: "Sincronizando datos", detail: "Solicitando la configuración, el estado del gateway, las lecturas y los eventos disponibles." }
    : systemMode === "waiting"
      ? { title: "Esperando primeras lecturas", detail: "El gateway está en línea. HoitLive Core espera el primer conjunto de mediciones del controlador CAM-5." }
      : systemMode === "offline"
        ? { title: "Gateway sin comunicación", detail: "La consulta confirmó que el gateway no mantiene comunicación activa. Las funciones administrativas siguen disponibles." }
        : systemMode === "error"
          ? { title: "No fue posible verificar la adquisición", detail: "La consulta al servidor falló. El portal no declara el gateway como desconectado hasta poder comprobarlo." }
          : { title: "Las lecturas están atrasadas", detail: "Los últimos datos superan el tiempo de frescura configurado. Revisa el enlace antes de tomar una decisión." };
  const resolvedTrendSensorId = sensors.some((sensor) => sensor.enabled && sensor.id === trendSensorId) ? trendSensorId : sensors.find((sensor) => sensor.enabled)?.id ?? "";

  const clientContextSelect = <label><span>Cliente</span><select value={sessionUser.clientId} onChange={(event) => { const firstSite = hierarchy?.sites.find((site) => site.active && site.clientId === event.target.value); if (firstSite) { routeHadView.current = false; void switchSite(firstSite.id); } }} aria-label="Cliente activo">{hierarchy?.clients.filter((client) => client.active).map((client) => <option key={client.id} value={client.id}>{client.name}</option>) ?? <option value={sessionUser.clientId}>{sessionUser.clientName}</option>}</select></label>;
  // La vista del cliente aparece cuando el cliente activo tiene más de un sitio activo.
  const clientSiteCount = (hierarchy?.sites ?? sessionUser.sites).filter((site) => site.clientId === sessionUser.clientId && (!("active" in site) || site.active)).length;
  const siteContextSelect = <label><span>Sitio</span><select value={sessionUser.siteId} onChange={(event) => void switchSite(event.target.value)} aria-label="Sitio activo">{(hierarchy?.sites ?? sessionUser.sites).filter((site) => site.clientId === sessionUser.clientId && (!("active" in site) || site.active)).map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}</select></label>;
  return (
    <FeedbackContext.Provider value={notify}>
    <ConfirmContext.Provider value={setConfirmRequest}>
    <RoleContext.Provider value={activeRole}>
    <TelemetryContext.Provider value={telemetryState}>
    <div className="app-shell">
      <a className="skip-link" href="#contenido-principal">Saltar al contenido</a>
      {menuOpen && <button className="mobile-scrim" aria-label="Cerrar navegación" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <div className={`brand-block ${sessionUser.clientLogoUpdatedAt ? "has-client-logo" : ""}`}>
          <SidebarBrand clientId={sessionUser.clientId} clientName={sessionUser.clientName} logoUpdatedAt={sessionUser.clientLogoUpdatedAt} />
          <button className="sidebar-close" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)}><X size={20} /></button>
        </div>

        <div className="sidebar-context" aria-label="Contexto operacional">{clientContextSelect}{siteContextSelect}</div>

        <nav className="sidebar-nav" aria-label="Navegación principal">
          {navGroups.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-group-heading"><p>{group.label}</p></div>
              <div className="nav-items">
                {group.items.filter((item) => item.id !== "client" || clientSiteCount > 1).map((item) => {
                  const Icon = item.icon;
                  const badgeCount = item.id === "alarms" ? alarmSummary.critical + alarmSummary.warning : null;
                  return (
                    <button key={item.id} className={isActiveNav(item.id) ? "active" : ""} onClick={() => navigate(item.id)} aria-current={isActiveNav(item.id) ? "page" : undefined} title={item.description}>
                      <Icon className="nav-icon" size={17} strokeWidth={1.8} aria-hidden="true" />
                      <span className="nav-item-label">{item.label}</span>
                      {badgeCount !== null && badgeCount > 0 && <b>{badgeCount}</b>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="sidebar-status">
          <button className={`user-card ${view === "account" ? "active" : ""}`} onClick={() => navigate("account")} aria-label="Abrir mi cuenta" title="Mi cuenta"><span className="user-avatar">{sessionUser.displayName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span className="user-copy"><strong>{sessionUser.displayName}</strong><small>{sessionUser.roleName}</small></span></button>
          <button className="sidebar-logout" onClick={toggleTheme} aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema oscuro"} title={theme === "dark" ? "Tema claro" : "Tema oscuro"}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button>
          <button className="sidebar-logout" onClick={logout} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={17} /></button>
        </div>
      </aside>

      <main className="main-shell" id="contenido-principal" tabIndex={-1}>
        <header className="topbar">
          <div className="topbar-left"><button className="menu-button" aria-label="Abrir navegación" onClick={() => setMenuOpen(true)}><Menu size={22} /></button>{sessionUser.clientLogoUpdatedAt ? <span className="mobile-brand mobile-client-logo"><ClientLogoImage clientId={sessionUser.clientId} version={sessionUser.clientLogoUpdatedAt} alt={sessionUser.clientName} /></span> : <span className="mobile-brand"><Zap size={18} fill="currentColor" /></span>}<div className="operational-context"><Building2 size={17} />{clientContextSelect}<ChevronRight size={14} />{siteContextSelect}<ChevronRight size={14} /><label><span>Punto de medición</span><select value={activePoint?.id ?? ""} onChange={(event) => { setTelemetryState({ status: "loading", data: null }); setSystemMode("loading"); setActivePointId(event.target.value); }} aria-label="Punto de medición activo"><option value="">Sin punto seleccionado</option>{hierarchy?.points.filter((point) => point.active).map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}</select></label></div></div>
          <div className="topbar-right"><div className={`live-state live-${siteStatus.tone}`} aria-live="polite" title={siteStatus.detail}><span /><strong>{siteStatus.title}</strong></div><button className={`topbar-alerts ${activeAlertCount ? "has-alerts" : ""}`} onClick={() => navigate("alarms")} aria-label={activeAlertCount ? `${activeAlertCount} ${activeAlertCount === 1 ? "alerta activa" : "alertas activas"}` : "Sin alertas activas"} title="Alertas"><BellRing size={17} />{activeAlertCount > 0 && <b>{activeAlertCount}</b>}</button></div>
        </header>

        <div className="content-scroll">
          <div className="page-content" key={sessionUser.siteId}>
            {/* Datos atrasados o en espera ya se ven en el estado de la barra superior y del punto; el aviso queda para fallas. */}
            {(systemMode === "offline" || systemMode === "error") && view !== "site" && <section className={`operational-banner banner-${systemMode}`} role={systemMode === "offline" || systemMode === "error" ? "alert" : "status"} aria-live="polite"><span>{systemMode === "offline" ? <PlugConnected size={19} />  : <AlertTriangle size={19} />}</span><div><strong>{systemMessage.title}</strong><p>{systemMessage.detail}</p></div>{<button onClick={() => { setTelemetryState({ status: "loading", data: null }); setSystemMode("loading"); setTelemetryRefreshKey((current) => current + 1); notify("Consultando nuevamente la telemetría.", "info"); }}><Refresh size={15} /> Reintentar</button>}</section>}
            {isPointView && activePoint ? <section className="point-heading">
              <div className="point-heading-top"><div><div className="point-heading-title"><h1>{activePoint.name}</h1><em className={`site-badge ${pointStatus.tone}`}>{pointStatus.label}</em></div>{pointMeta && <p>{pointMeta}</p>}</div><div className="heading-actions">{isConditionPoint && (view === "overview" || view === "cabinet") && <button className="secondary-button" onClick={() => setVisibilityOpen(true)} disabled={!activePoint || !sensors.some((sensor) => sensor.enabled)} aria-label="Personalizar canales" title="Personalizar canales"><AdjustmentsHorizontal size={16} aria-hidden="true" /><span>Personalizar canales</span></button>}{view !== "site" && view !== "assets" && view !== "settings" && view !== "provisioning" && view !== "users" && view !== "notifications" && view !== "account" && view !== "reports" && view !== "diagnostics" && view !== "commissioning" && view !== "trends" && view !== "history" && <button className="secondary-button" onClick={exportCsv} aria-label="Exportar" title="Exportar"><Download size={16} aria-hidden="true" /><span>Exportar</span></button>}</div></div>
              <nav className="point-tabs" aria-label="Secciones del punto">{visiblePointTabs.map((tab) => <button key={tab.id} type="button" className={view === tab.id ? "active" : ""} aria-current={view === tab.id ? "page" : undefined} onClick={() => navigate(tab.id)}>{tab.label}</button>)}</nav>
            </section> :             <section className="page-heading"><div><h1 title={viewTitles[view].description}>{viewTitles[view].title}</h1></div><div className="heading-actions">{isConditionPoint && (view === "overview" || view === "cabinet") && <button className="secondary-button" onClick={() => setVisibilityOpen(true)} disabled={!activePoint || !sensors.some((sensor) => sensor.enabled)} aria-label="Personalizar canales" title="Personalizar canales"><AdjustmentsHorizontal size={16} aria-hidden="true" /><span>Personalizar canales</span></button>}{view !== "client" && view !== "site" && view !== "assets" && view !== "settings" && view !== "provisioning" && view !== "users" && view !== "notifications" && view !== "account" && view !== "reports" && view !== "diagnostics" && view !== "commissioning" && view !== "trends" && view !== "history" && <button className="secondary-button" onClick={exportCsv} aria-label="Exportar" title="Exportar"><Download size={16} aria-hidden="true" /><span>Exportar</span></button>}</div></section>}
            {view === "client" && <ClientOverviewView onOpenSite={(siteId) => void openClientSite(siteId)} onOpenPoint={(siteId, pointId) => void openClientPoint(siteId, pointId)} />}
            {view === "site" && <SiteOverviewView siteName={sessionUser.siteName} onOpenPoint={(pointId) => { if (pointId !== activePointId) { setTelemetryState({ status: "loading", data: null }); setSystemMode("loading"); setActivePointId(pointId); } navigate("overview"); }} onDiagnose={() => navigate("diagnostics")} onOpenAlarms={() => navigate("alarms")} />}
            {view === "overview" && !isConditionPoint && activePoint && <PointDetailView assetId={activePoint.id} onOpenAlarms={() => navigate("alarms")} onOpenSettings={() => navigate("settings")} />}
            {view === "overview" && isConditionPoint && <Overview onNavigate={navigate} onOpenTrend={openChannelTrend} onAcknowledge={acknowledge} activeAlarms={alarmPreview} alarmSummary={alarmSummary} point={activePoint} />}
            {view === "cabinet" && isConditionPoint && <CabinetView onOpenTrend={openChannelTrend} />}
            {view === "diagnostics" && <DatabaseDiagnosticsView assetId={activePoint?.id ?? ""} canExecute={sessionUser.permissions.includes("diagnostics.execute")} notify={notify} />}
            {view === "commissioning" && <Cam5CommissioningView assetId={activePoint?.id ?? ""} canExecute={sessionUser.permissions.includes("commissioning.execute")} notify={notify} confirm={(request) => setConfirmRequest(request)} onOpenSettings={() => navigate("settings")} onOpenReports={() => navigate("reports")} />}
            {view === "trends" && <TrendsView assetId={activePoint?.id ?? ""} channels={sensors.map((sensor) => ({ id: sensor.id, label: sensor.label, zone: sensor.zone, unit: sensor.unit, state: sensor.state, enabled: sensor.enabled }))} period={period} setPeriod={setPeriod} selectedId={resolvedTrendSensorId} onSelectChannel={selectTrendChannel} rangeWindow={trendWindow} setRangeWindow={setTrendWindow} canExport={sessionUser.permissions.includes("history.export")} notify={notify} />}
            {view === "alarms" && <AlarmsView assetId={activePoint?.id ?? ""} permissions={sessionUser.permissions} onSummaryChange={setAlarmSummary} onOpenTrend={openAlarmTrend} />}
            {view === "history" && <HistoryView assetId={activePoint?.id ?? ""} canExport={sessionUser.permissions.includes("history.export")} notify={notify} onOpenTrend={openTrendRange} />}
            {view === "assets" && <OperationalHierarchyView hierarchy={hierarchy} loading={hierarchyLoading} permissions={sessionUser.permissions} platformStaff={Boolean(sessionUser.platformStaff)} onReload={loadHierarchy} onSwitchSite={switchSite} onClientLogoChanged={(clientId, logoUpdatedAt) => setSessionUser((current) => current && current.clientId === clientId ? { ...current, clientLogoUpdatedAt: logoUpdatedAt } : current)} />}
            {view === "reports" && <SiteReportsView canGenerate={sessionUser.permissions.includes("reports.generate")} canSchedule={sessionUser.permissions.includes("reports.schedule")} notify={notify} confirm={(request) => setConfirmRequest(request)} pointReports=<DatabaseReportsView assetId={activePoint?.id ?? ""} assetLabel={activePoint ? `${activePoint.code} · ${activePoint.name}` : "Sin punto seleccionado"} timezone={hierarchy?.sites.find((site) => site.id === sessionUser.siteId)?.timezone ?? "America/Santiago"} canGenerate={sessionUser.permissions.includes("reports.generate")} canSchedule={sessionUser.permissions.includes("reports.schedule")} notify={notify} confirm={(request) => setConfirmRequest(request)} /> />}
            {view === "settings" && <DatabaseSettingsView assetId={activePoint?.id ?? ""} canWrite={sessionUser.permissions.includes("settings.write")} notify={notify} confirm={(request) => setConfirmRequest(request)} onReloadHierarchy={loadHierarchy} />}
            {view === "provisioning" && <GatewayProvisioningView canWrite={sessionUser.permissions.includes("settings.write")} notify={notify} confirm={(request) => setConfirmRequest(request)} />}
            {view === "users" && <UsersView currentUserId={sessionUser.id} sites={sessionUser.sites} activeSiteId={sessionUser.siteId} />}
            {view === "notifications" && <NotificationsView canWrite={sessionUser.permissions.includes("notifications.write")} />}
            {view === "account" && <AccountView notify={notify} confirm={(request) => setConfirmRequest(request)} onProfileUpdated={(displayName) => setSessionUser((current) => current ? { ...current, displayName } : current)} />}
          </div>
        </div>
      </main>
      {activePoint && <ChannelVisibilityDialog open={visibilityOpen} assetId={activePoint.id} sensors={sensors} onClose={() => setVisibilityOpen(false)} onSaved={() => setTelemetryRefreshKey((current) => current + 1)} />}
      {notice && <div className={`portal-notice notice-${notice.tone}`} role="status" aria-live="polite" key={notice.id}><CheckCircle2 size={18} /><span>{notice.message}</span><button onClick={() => setNotice(null)} aria-label="Cerrar notificación"><X size={16} /></button></div>}
      {confirmRequest && <div className="confirm-backdrop" role="presentation" onMouseDown={() => setConfirmRequest(null)}><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onMouseDown={(event) => event.stopPropagation()}><span className={`confirm-icon ${confirmRequest.tone === "danger" ? "danger" : ""}`}>{confirmRequest.tone === "danger" ? <AlertTriangle size={22} /> : <ShieldCheck size={22} />}</span><div><span className="eyebrow">Confirmación requerida</span><h2 id="confirm-title">{confirmRequest.title}</h2><p>{confirmRequest.detail}</p></div><div className="confirm-actions"><button className="secondary-button" onClick={() => setConfirmRequest(null)}>Cancelar</button><button className={confirmRequest.tone === "danger" ? "danger-button" : "primary-button"} onClick={() => { const action = confirmRequest.onConfirm; setConfirmRequest(null); action(); }}>{confirmRequest.confirmLabel}</button></div></section></div>}
    </div>
    </TelemetryContext.Provider>
    </RoleContext.Provider>
    </ConfirmContext.Provider>
    </FeedbackContext.Provider>
  );
}
