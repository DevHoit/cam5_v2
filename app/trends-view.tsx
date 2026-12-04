"use client";

import { useEffect, useMemo, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  IconActivity as Activity,
  IconAlertTriangle as AlertTriangle,
  IconChartLine as ChartLine,
  IconChevronDown as ChevronDown,
  IconDownload as Download,
  IconRefresh as Refresh,
  IconZoomReset as ZoomReset,
} from "@tabler/icons-react";

type TrendPoint = { timestamp: string; value: number | null; minimum: number | null; maximum: number | null; quality: "good" | "stale" | "bad"; validSamples: number; totalSamples: number };
type TrendSeries = {
  id: string;
  code: string;
  name: string;
  zone: string | null;
  metric: string;
  unit: string;
  warningThreshold: number | null;
  criticalThreshold: number | null;
  stats: { firstValue: number | null; lastValue: number | null; minimum: number | null; maximum: number | null; average: number | null; variation: number | null; qualityPercent: number | null; validSamples: number; totalSamples: number };
  points: TrendPoint[];
};
type TrendResponse = {
  asset: { id: string; code: string; name: string };
  from: string;
  to: string;
  resolution: { key: string; bucketSeconds: number; label: string; source: string; expectedStepSeconds: number };
  series: TrendSeries[];
};
type TrendWindow = { from: string; to: string };
type ChannelOption = { id: string; label: string; zone: string; unit: string; state: "normal" | "warning" | "critical"; enabled: boolean };

const COLORS = ["#0284c7", "#7c3aed", "#d97706", "#059669", "#dc2626", "#0891b2", "#c026d3", "#65a30d", "#ea580c", "#4f46e5", "#be185d", "#0d9488", "#78716c", "#ca8a04", "#2563eb", "#9333ea"];
/** Diferencia con la mediana de los sensores desde la que un sensor se destaca como "se despega". */
const DEVIATION_HIGHLIGHT = 10;
const PERIODS = ["1 h", "6 h", "24 h", "7 días", "30 días", "Personalizado"] as const;
const PERIOD_MS: Record<string, number> = { "1 h": 3600_000, "6 h": 6 * 3600_000, "24 h": 24 * 3600_000, "7 días": 7 * 86400_000, "30 días": 30 * 86400_000 };

async function requestTrend(path: string) {
  const response = await fetch(path, { credentials: "include" });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error || "No fue posible consultar la tendencia.");
  }
  return response.json() as Promise<TrendResponse>;
}

async function downloadCsv(path: string) {
  const response = await fetch(path, { credentials: "include" });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error || "No fue posible exportar la tendencia.");
  }
  const disposition = response.headers.get("content-disposition") || "";
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] || "hoitlive-tendencias.csv";
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function valueLabel(value: number | null, unit: string, digits = 1) {
  return value === null || !Number.isFinite(value) ? "—" : `${value.toFixed(digits)} ${unit}`.trim();
}

/** Paso "redondo" (1, 2, 2.5 o 5 × 10^n) para que el eje Y muestre valores legibles. */
function niceStep(span: number, targetTicks = 5) {
  const raw = Math.max(span, 1e-6) / targetTicks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return factor * magnitude;
}

const DATE_TIME = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const DATE_TIME_SECONDS = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const TIME_ONLY = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });
const DAY_ONLY = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short" });

function localInputValue(iso: string) {
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function pathSegments(series: TrendSeries, fromMs: number, toMs: number, yMin: number, yMax: number, expectedStepMs: number) {
  const segments: string[] = [];
  let current: string[] = [];
  let previousTime: number | null = null;
  // Un punto aislado se dibuja como un trazo mínimo (con extremo redondo se ve como un punto).
  const close = () => { if (current.length) segments.push(current.length === 1 ? `${current[0]} l 0.01 0` : current.join(" ")); current = []; };
  for (const point of series.points) {
    const time = new Date(point.timestamp).getTime();
    if (point.value === null || point.quality === "bad") {
      close();
      previousTime = time;
      continue;
    }
    // Un salto de tiempo corta la línea, pero la lectura que llega después se conserva y abre el tramo
    // siguiente (antes se descartaba, y con lecturas espaciadas el gráfico quedaba vacío).
    if (previousTime !== null && time - previousTime > expectedStepMs * 2.5) close();
    const x = Math.max(0, Math.min(1000, (time - fromMs) / Math.max(1, toMs - fromMs) * 1000));
    const y = 300 - (point.value - yMin) / Math.max(.0001, yMax - yMin) * 270;
    current.push(`${current.length ? "L" : "M"} ${x.toFixed(2)} ${y.toFixed(2)}`);
    previousTime = time;
  }
  close();
  return segments;
}

export function TrendsView({
  assetId,
  channels,
  period,
  setPeriod,
  selectedId,
  onSelectChannel,
  rangeWindow,
  setRangeWindow,
  canExport,
  notify,
}: {
  assetId: string;
  channels: ChannelOption[];
  period: string;
  setPeriod: (period: string) => void;
  selectedId: string;
  onSelectChannel: (id: string) => void;
  rangeWindow: TrendWindow | null;
  setRangeWindow: (value: TrendWindow | null) => void;
  canExport: boolean;
  notify: (message: string, tone?: "success" | "info" | "warning") => void;
}) {
  const activeChannels = channels.filter((channel) => channel.enabled);
  const primaryOption = activeChannels.find((channel) => channel.id === selectedId) ?? activeChannels[0];
  const [comparisons, setComparisons] = useState<string[]>([]);
  const [compareAll, setCompareAll] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);
  const temperatureOptions = activeChannels.filter((channel) => channel.unit === "°C");
  const [resolution, setResolution] = useState("auto");
  const [result, setResult] = useState<TrendResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [dragStart, setDragStart] = useState<number | null>(null);
  const [dragCurrent, setDragCurrent] = useState<number | null>(null);
  const channelCodes = compareAll ? temperatureOptions.map((channel) => channel.id) : [primaryOption?.id, ...comparisons].filter(Boolean) as string[];
  const channelKey = channelCodes.join(",");

  const activeRange = useMemo(() => {
    if (period === "Personalizado" && rangeWindow) return rangeWindow;
    const to = new Date(now);
    return { from: new Date(to.getTime() - (PERIOD_MS[period] || PERIOD_MS["24 h"])).toISOString(), to: to.toISOString() };
  }, [now, period, rangeWindow]);
  const rangeSeconds = (new Date(activeRange.to).getTime() - new Date(activeRange.from).getTime()) / 1000;
  const maximumResolutionRange: Record<string, number> = { raw: 2 * 3600, "60": 7 * 86400, "300": 90 * 86400, "3600": 2 * 365 * 86400, "86400": 5 * 365 * 86400 };
  const effectiveResolution = resolution !== "auto" && rangeSeconds > maximumResolutionRange[resolution] ? "auto" : resolution;
  const compareOptions = activeChannels.filter((channel) => channel.id !== primaryOption?.id && !comparisons.includes(channel.id) && channel.unit === primaryOption?.unit);

  useEffect(() => {
    if (period === "Personalizado") return;
    const polling = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(polling);
  }, [period]);

  useEffect(() => {
    if (!assetId || !channelKey) return;
    let active = true;
    const timeout = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ assetId, channels: channelKey, from: activeRange.from, to: activeRange.to, resolution: effectiveResolution });
        const data = await requestTrend(`/api/v1/trends?${params}`);
        if (active) setResult(data);
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "No fue posible consultar la tendencia.");
      } finally {
        if (active) setLoading(false);
      }
    }, 120);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [activeRange.from, activeRange.to, assetId, channelKey, effectiveResolution, refreshKey]);

  const primary = result?.series[0] ?? null;
  const unit = primary?.unit ?? primaryOption?.unit ?? "";
  const exceeded = !primary || primary.stats.maximum === null ? "" : primary.criticalThreshold !== null && primary.stats.maximum >= primary.criticalThreshold ? "critical" : primary.warningThreshold !== null && primary.stats.maximum >= primary.warningThreshold ? "warning" : "normal";
  const seriesOpacity = (id: string) => focused && focused !== id ? .14 : 1;
  const validValues = result?.series.flatMap((series) => series.points.flatMap((point) => point.value === null ? [] : [point.minimum ?? point.value, point.maximum ?? point.value])) ?? [];
  const thresholds = primary ? [primary.warningThreshold, primary.criticalThreshold].filter((value): value is number => value !== null) : [];
  const rawMin = validValues.length ? Math.min(...validValues, ...thresholds) : 0;
  const rawMax = validValues.length ? Math.max(...validValues, ...thresholds) : 100;
  const padding = Math.max(.5, (rawMax - rawMin) * .08);
  const yStep = niceStep(rawMax - rawMin + padding * 2);
  const yMin = Math.floor((rawMin - padding) / yStep) * yStep;
  const yMax = Math.ceil((rawMax + padding) / yStep) * yStep;
  const yDecimals = yStep >= 1 ? 0 : yStep >= .1 ? 1 : 2;
  const fromMs = new Date(result?.from ?? activeRange.from).getTime();
  const toMs = new Date(result?.to ?? activeRange.to).getTime();
  const expectedStepMs = (result?.resolution.expectedStepSeconds ?? 2) * 1000;
  const yTicks = Array.from({ length: Math.round((yMax - yMin) / yStep) + 1 }, (_, index) => {
    const value = yMax - index * yStep;
    const ratio = (yMax - value) / Math.max(1e-9, yMax - yMin);
    return { ratio, value, y: 30 + ratio * 270 };
  });
  const xTicks = [0, .25, .5, .75, 1].map((ratio) => new Date(fromMs + (toMs - fromMs) * ratio));
  const thresholdMarkers = primary ? [
    primary.criticalThreshold === null ? null : { key: "critical", label: "Crítico", value: primary.criticalThreshold, lineY: 300 - (primary.criticalThreshold - yMin) / Math.max(.0001, yMax - yMin) * 270 },
    primary.warningThreshold === null ? null : { key: "warning", label: "Advertencia", value: primary.warningThreshold, lineY: 300 - (primary.warningThreshold - yMin) / Math.max(.0001, yMax - yMin) * 270 },
  ].filter((marker): marker is { key: string; label: string; value: number; lineY: number } => marker !== null).map((marker) => ({ ...marker, labelY: marker.lineY })) : [];
  if (thresholdMarkers.length === 2 && Math.abs(thresholdMarkers[0].labelY - thresholdMarkers[1].labelY) < 28) {
    const center = (thresholdMarkers[0].labelY + thresholdMarkers[1].labelY) / 2;
    thresholdMarkers[0].labelY = Math.max(44, center - 15);
    thresholdMarkers[1].labelY = Math.min(286, center + 15);
  }
  const cursorTime = hoverX === null ? null : fromMs + (toMs - fromMs) * hoverX / 1000;
  const cursorItems = cursorTime === null ? [] : (result?.series.map((series, index) => {
    const point = series.points.reduce<TrendPoint | null>((nearest, candidate) => !nearest || Math.abs(new Date(candidate.timestamp).getTime() - cursorTime) < Math.abs(new Date(nearest.timestamp).getTime() - cursorTime) ? candidate : nearest, null);
    return point ? { series, point, color: COLORS[index % COLORS.length] } : null;
  }).filter(Boolean) as Array<{ series: TrendSeries; point: TrendPoint; color: string }> || []);

  // Todas las temperaturas: cuánto se aleja cada sensor de la mediana de los sensores de proceso, en el
  // instante del cursor o, sin cursor, en la última muestra válida de cada uno.
  const deviationTime = cursorTime ?? toMs;
  const deviationRows = compareAll && result ? (() => {
    const tolerance = Math.max(expectedStepMs * 2, 120_000);
    const rows = result.series.map((series, index) => {
      const candidates = series.points.filter((point) => point.value !== null && new Date(point.timestamp).getTime() <= deviationTime + tolerance / 2);
      const point = cursorTime === null ? candidates.at(-1) : candidates.reduce<TrendPoint | undefined>((nearest, candidate) => !nearest || Math.abs(new Date(candidate.timestamp).getTime() - cursorTime) < Math.abs(new Date(nearest.timestamp).getTime() - cursorTime) ? candidate : nearest, undefined);
      const usable = point && Math.abs(new Date(point.timestamp).getTime() - deviationTime) <= (cursorTime === null ? 15 * 60_000 : tolerance) ? point : undefined;
      return { series, color: COLORS[index % COLORS.length], value: usable?.value ?? null };
    });
    const process = rows.filter((row) => row.series.metric === "temperature" && row.value !== null).map((row) => row.value!).sort((a, b) => a - b);
    const median = process.length ? (process.length % 2 ? process[(process.length - 1) / 2] : (process[process.length / 2 - 1] + process[process.length / 2]) / 2) : null;
    // El ambiente se muestra como referencia, sin diferencia ni destacado, al final de la lista.
    return { median, rows: rows.map((row) => ({ ...row, deviation: row.value === null || median === null || row.series.metric !== "temperature" ? null : row.value - median }))
      .sort((a, b) => (b.deviation === null ? -1 : Math.abs(b.deviation)) - (a.deviation === null ? -1 : Math.abs(a.deviation))) };
  })() : null;

  const addComparison = (code: string) => {
    if (!code || comparisons.length >= 3) return;
    setComparisons((current) => current.includes(code) ? current : [...current, code]);
  };
  const changePeriod = (next: string) => {
    if (next === "Personalizado" && !rangeWindow) setRangeWindow({ from: new Date(now - 24 * 3600_000).toISOString(), to: new Date(now).toISOString() });
    if (next !== "Personalizado") setRangeWindow(null);
    setPeriod(next);
  };
  const updateCustomRange = (key: keyof TrendWindow, value: string) => {
    const next = new Date(value);
    if (!Number.isFinite(next.getTime())) return;
    setRangeWindow({ from: rangeWindow?.from ?? activeRange.from, to: rangeWindow?.to ?? activeRange.to, [key]: next.toISOString() });
  };
  const exportCurrent = async () => {
    try {
      const params = new URLSearchParams({ assetId, channels: channelKey, from: activeRange.from, to: activeRange.to, resolution: effectiveResolution, format: "csv" });
      await downloadCsv(`/api/v1/trends?${params}`);
      notify("Tendencia exportada con el rango y canales seleccionados.", "info");
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : "No fue posible exportar la tendencia.", "warning");
    }
  };
  const pointerX = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rectangle = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1000, (event.clientX - rectangle.left) / rectangle.width * 1000));
  };
  const finishZoom = () => {
    if (dragStart === null || dragCurrent === null || Math.abs(dragCurrent - dragStart) < 25) { setDragStart(null); setDragCurrent(null); return; }
    const start = Math.min(dragStart, dragCurrent) / 1000;
    const end = Math.max(dragStart, dragCurrent) / 1000;
    const nextFrom = new Date(fromMs + (toMs - fromMs) * start);
    const nextTo = new Date(fromMs + (toMs - fromMs) * end);
    if (nextTo.getTime() - nextFrom.getTime() >= 60_000) {
      setRangeWindow({ from: nextFrom.toISOString(), to: nextTo.toISOString() });
      setPeriod("Personalizado");
    }
    setDragStart(null);
    setDragCurrent(null);
  };

  if (!assetId || !primaryOption) return <article className="panel trend-empty"><ChartLine size={25} /><h2>Selecciona un punto con canales activos</h2><p>La tendencia necesita un canal configurado dentro del contexto operacional.</p></article>;
  return <>
    <section className="trend-control-panel">
      <div className="trend-primary-controls"><label className="channel-select"><Activity size={17} /><span><small>Canal principal</small><select value={primaryOption.id} disabled={compareAll} onChange={(event) => { setComparisons([]); onSelectChannel(event.target.value); }} aria-label="Canal principal">{activeChannels.map((channel) => <option key={channel.id} value={channel.id}>{channel.id} · {channel.label}</option>)}</select></span><ChevronDown size={14} /></label><div className="trend-range-tabs" aria-label="Rango temporal">{PERIODS.map((item) => <button key={item} className={period === item ? "active" : ""} onClick={() => changePeriod(item)}>{item}</button>)}</div></div>
      <div className="trend-secondary-controls">{temperatureOptions.length >= 2 && <button type="button" className={`trend-all-toggle ${compareAll ? "active" : ""}`} aria-pressed={compareAll} onClick={() => { setCompareAll((value) => !value); setFocused(null); }}><ChartLine size={16} /> Todas las temperaturas</button>}{!compareAll && <label><span>Comparar con</span><select value="" onChange={(event) => addComparison(event.target.value)} disabled={!compareOptions.length || comparisons.length >= 3}><option value="">{comparisons.length >= 3 ? "Máximo 3 comparaciones" : compareOptions.length ? `Agregar canal en ${primaryOption.unit}` : "Sin canales en la misma unidad"}</option>{compareOptions.map((channel) => <option key={channel.id} value={channel.id}>{channel.id} · {channel.label}</option>)}</select><ChevronDown size={13} /></label>}<label><span>Resolución</span><select value={effectiveResolution} onChange={(event) => setResolution(event.target.value)}><option value="auto">Automática</option><option value="raw" disabled={rangeSeconds > 2 * 3600}>Cruda · máx. 2 h</option><option value="60" disabled={rangeSeconds > 7 * 86400}>1 minuto</option><option value="300" disabled={rangeSeconds > 90 * 86400}>5 minutos</option><option value="3600" disabled={rangeSeconds > 2 * 365 * 86400}>1 hora</option><option value="86400">1 día</option></select><ChevronDown size={13} /></label>{canExport && <button className="primary-button" onClick={() => void exportCurrent()} disabled={loading}><Download size={16} /> Exportar CSV</button>}</div>
      {period === "Personalizado" && rangeWindow && <div className="trend-custom-range"><label><span>Desde</span><input type="datetime-local" value={localInputValue(rangeWindow.from)} max={localInputValue(rangeWindow.to)} onChange={(event) => updateCustomRange("from", event.target.value)} /></label><label><span>Hasta</span><input type="datetime-local" value={localInputValue(rangeWindow.to)} min={localInputValue(rangeWindow.from)} max={localInputValue(new Date().toISOString())} onChange={(event) => updateCustomRange("to", event.target.value)} /></label><button onClick={() => changePeriod("24 h")}><ZoomReset size={15} /> Restablecer 24 h</button></div>}
      {!compareAll && comparisons.length > 0 && <div className="trend-comparison-chips"><span>Comparación:</span>{comparisons.map((code, index) => <button key={code} aria-label={`Quitar ${code} de la comparación`} onClick={() => setComparisons((current) => current.filter((item) => item !== code))}><i style={{ background: COLORS[(index + 1) % COLORS.length] }} />{code}<b>×</b></button>)}</div>}
    </section>

    {error && <div className="data-error"><AlertTriangle size={18} /><div><strong>No se pudo cargar la tendencia</strong><p>{error}</p></div><button onClick={() => setRefreshKey((value) => value + 1)}>Reintentar</button></div>}

    <article className="panel trend-chart-panel">
      <header><div><span className="eyebrow">{compareAll ? `${result?.series.length ?? temperatureOptions.length} sensores` : primary?.code ?? primaryOption.id} · {result?.resolution.label ?? "Resolución automática"}</span><h2>{compareAll ? "Todas las temperaturas" : primary?.name ?? primaryOption.label}</h2><p>{compareAll ? "Comparación entre sensores" : primary?.zone ?? primaryOption.zone} · {DATE_TIME.format(new Date(activeRange.from))} → {DATE_TIME.format(new Date(activeRange.to))}</p></div>{loading && <span className="trend-source-pill"><Refresh className="spin" size={14} aria-hidden="true" /> Actualizando</span>}</header>
      {deviationRows && <div className="trend-deviation">
        <p>{cursorTime === null ? "Última lectura de cada sensor" : `A las ${DATE_TIME_SECONDS.format(new Date(cursorTime))}`} · diferencia con la mediana de los sensores{deviationRows.median === null ? "" : ` (${valueLabel(deviationRows.median, "°C")})`}. Se destaca sobre {DEVIATION_HIGHLIGHT} °C.</p>
        <div className="trend-deviation-list">{deviationRows.rows.map((row) => <button type="button" key={row.series.id} className={`${row.deviation !== null && Math.abs(row.deviation) >= DEVIATION_HIGHLIGHT ? "outlier" : ""} ${focused === row.series.id ? "active" : ""}`} onClick={() => setFocused((current) => current === row.series.id ? null : row.series.id)} title={row.series.name}>
          <i style={{ background: row.color }} /><b>{row.series.code}</b><span>{valueLabel(row.value, "°C")}</span><small>{row.value === null ? "sin dato" : row.series.metric !== "temperature" ? "amb." : row.deviation === null ? "—" : `${row.deviation >= 0 ? "+" : ""}${row.deviation.toFixed(1)}`}</small>
        </button>)}</div>
      </div>}
      {!compareAll && <dl className="trend-stats">
        <div><dt>Última</dt><dd>{valueLabel(primary?.stats.lastValue ?? null, unit)}</dd></div>
        <div><dt>Promedio</dt><dd>{valueLabel(primary?.stats.average ?? null, unit)}</dd></div>
        <div><dt>Mínimo</dt><dd>{valueLabel(primary?.stats.minimum ?? null, unit)}</dd></div>
        <div><dt>Máximo</dt><dd>{valueLabel(primary?.stats.maximum ?? null, unit)}</dd></div>
        <div><dt>Variación</dt><dd>{primary?.stats.variation === null || primary?.stats.variation === undefined ? "—" : `${primary.stats.variation >= 0 ? "+" : ""}${primary.stats.variation.toFixed(1)} ${unit}`}</dd></div>
        <div><dt>Calidad</dt><dd>{primary?.stats.qualityPercent === null || primary?.stats.qualityPercent === undefined ? "—" : `${Number(primary.stats.qualityPercent.toFixed(1))}%`}<small>{primary ? `${primary.stats.validSamples.toLocaleString("es-CL")} de ${primary.stats.totalSamples.toLocaleString("es-CL")}` : ""}</small></dd></div>
        <div className={`trend-stats-status ${exceeded}`}><dt>Umbrales</dt><dd>{exceeded === "critical" ? "Superó el crítico" : exceeded === "warning" ? "Superó la advertencia" : exceeded === "normal" ? "Bajo los umbrales" : "—"}</dd></div>
      </dl>}
      <div className="trend-chart-body">
        <div className="trend-y-axis">{yTicks.map((tick) => <span key={tick.ratio} style={{ top: `${tick.ratio * 100}%` }}>{tick.value.toFixed(yDecimals)}</span>)}</div>
        <div className={`trend-svg-wrap ${dragStart !== null ? "selecting" : ""}`} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); const x = pointerX(event); setDragStart(x); setDragCurrent(x); }} onPointerMove={(event) => { const x = pointerX(event); setHoverX(x); if (dragStart !== null) setDragCurrent(x); }} onPointerUp={finishZoom} onPointerCancel={finishZoom} onPointerLeave={() => { if (dragStart === null) setHoverX(null); }}>
          <svg viewBox="0 0 1000 320" preserveAspectRatio="none" role="img" aria-label="Gráfico de tendencias por canal">
            <g className="trend-grid-lines">{yTicks.map((tick) => <line key={tick.ratio} x1="0" x2="1000" y1={tick.y} y2={tick.y} />)}</g>
            {thresholdMarkers.map((marker) => <g key={marker.key} className={`trend-threshold ${marker.key}`}><line x1="0" x2="1000" y1={marker.lineY} y2={marker.lineY} /></g>)}
            {!compareAll && result?.series[0]?.points.filter((point) => point.quality === "bad" || (point.quality === "stale" && point.validSamples * 2 <= point.totalSamples)).map((point) => { const x = (new Date(point.timestamp).getTime() - fromMs) / Math.max(1, toMs - fromMs) * 1000; return <rect key={point.timestamp} className={`quality-band ${point.quality}`} x={x - 2} y="30" width="4" height="270" />; })}
            {result?.series.map((series, index) => pathSegments(series, fromMs, toMs, yMin, yMax, expectedStepMs).map((path, segment) => <path key={`${series.id}-${segment}`} className={`trend-series-path ${focused === series.id ? "focused" : ""} ${series.metric === "ambient_temperature" && compareAll ? "ambient" : ""}`} d={path} style={{ stroke: COLORS[index % COLORS.length], opacity: seriesOpacity(series.id) }} />))}
            {result?.resolution.key === "raw" && result.series.map((series, index) => series.points.length <= 240 ? series.points.map((point) => point.value === null || point.quality === "bad" ? null : <circle key={`${series.id}-${point.timestamp}`} className="trend-series-dot" cx={(new Date(point.timestamp).getTime() - fromMs) / Math.max(1, toMs - fromMs) * 1000} cy={300 - (point.value - yMin) / Math.max(.0001, yMax - yMin) * 270} r="2.7" style={{ fill: COLORS[index % COLORS.length], opacity: seriesOpacity(series.id) }} />) : null)}
            {hoverX !== null && <line className="trend-cursor-line" x1={hoverX} x2={hoverX} y1="30" y2="300" />}
            {cursorItems.map((item) => item.point.value === null ? null : <circle key={item.series.id} className="trend-cursor-point" cx={(new Date(item.point.timestamp).getTime() - fromMs) / Math.max(1, toMs - fromMs) * 1000} cy={300 - (item.point.value - yMin) / Math.max(.0001, yMax - yMin) * 270} r="5" style={{ fill: item.color }} />)}
            {dragStart !== null && dragCurrent !== null && <rect className="trend-selection" x={Math.min(dragStart, dragCurrent)} y="30" width={Math.abs(dragCurrent - dragStart)} height="270" />}
          </svg>
          {thresholdMarkers.map((marker) => <div key={marker.key} className={`trend-threshold-label ${marker.key}`} style={{ top: `${marker.labelY / 320 * 100}%` }}><span>{marker.label}</span><strong>{valueLabel(marker.value, primary?.unit ?? primaryOption.unit)}</strong></div>)}
          {!loading && !error && !validValues.length && <div className="trend-chart-empty"><ChartLine size={25} /><strong>Sin muestras para este periodo</strong><span>La línea aparecerá cuando el gateway envíe datos del canal.</span></div>}
          {cursorItems.length > 0 && hoverX !== null && <div className={`trend-tooltip ${hoverX > 720 ? "align-right" : ""}`} style={{ left: `${hoverX / 10}%` }}><strong>{DATE_TIME_SECONDS.format(new Date(cursorItems[0].point.timestamp))}</strong>{(compareAll ? [...cursorItems].sort((a, b) => (b.point.value ?? -Infinity) - (a.point.value ?? -Infinity)) : cursorItems).map((item) => <span key={item.series.id}><i style={{ background: item.color }} /><b>{item.series.code}</b>{valueLabel(item.point.value, item.series.unit)}<small>{item.point.quality === "good" ? "Válida" : item.point.quality === "stale" ? "Parcial" : "Inválida"}</small></span>)}</div>}
        </div>
        <div className="trend-x-axis">{xTicks.map((date, index) => <span key={index}>{rangeSeconds > 7 * 86400 ? DAY_ONLY.format(date) : rangeSeconds > 86400 ? DATE_TIME.format(date) : TIME_ONLY.format(date)}</span>)}</div>
      </div>
      <footer><div className="trend-legend">{result?.series.map((series, index) => compareAll
          ? <button type="button" key={series.id} className={focused === series.id ? "active" : ""} onClick={() => setFocused((current) => current === series.id ? null : series.id)} title="Destacar este sensor"><i style={{ background: COLORS[index % COLORS.length] }} />{series.code}</button>
          : <span key={series.id}><i style={{ background: COLORS[index % COLORS.length] }} />{series.code} · {series.unit}</span>)}{!compareAll && <><span className="quality-legend"><i />Intervalo parcial</span><span className="quality-legend bad"><i />Muestra inválida</span></>}</div><p>Arrastra horizontalmente sobre el gráfico para ampliar un intervalo.</p></footer>
    </article>
  </>;
}
