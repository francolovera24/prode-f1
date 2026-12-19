import { LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { esc } from "./ui";

echarts.use([LineChart, GridComponent, TooltipComponent, MarkLineComponent, CanvasRenderer]);

export interface Series {
  id: string;
  name: string;
  color: string;
  values: (number | null)[];
  /** Trazo distinto cuando dos personas comparten escudería. */
  dash?: string;
  /** Color del nombre. El campeón vigente usa dorado; la línea sigue en el color de la escudería. */
  labelColor?: string;
  suffix?: string;
}

export interface ChartOptions {
  labels: string[];
  titles?: string[];
  series: Series[];
  mode: "position" | "points";
  /** Fechas visibles. Un decimal dibuja el tramo hacia la fecha siguiente. */
  upto?: number;
  /** En puntos, el eje pasa por cero y acepta valores negativos. */
  signed?: boolean;
  /** Muestra una etiqueta del eje cada N fechas. La última siempre entra. */
  labelStep?: number;
  /** Animación de entrada. La gala la apaga porque redibuja cuadro a cuadro. */
  animate?: boolean;
}

interface LiveChart {
  chart: echarts.ECharts;
  options: ChartOptions;
  observer: ResizeObserver;
}

const live = new Map<HTMLElement, LiveChart>();
const pending = new Map<string, ChartOptions>();
let seq = 0;
let watching = false;

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function resolveColor(color: string): string {
  const m = color.match(/^var\((--[\w-]+)\)$/);
  return m ? token(m[1]) || color : color;
}

function niceMax(v: number): number {
  if (v <= 10) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

function dashOf(dash: string | undefined): number[] | undefined {
  if (!dash) return undefined;
  const parts = dash.split(/\s+/).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return parts.length ? parts : undefined;
}

function shownCount(o: ChartOptions): number {
  return Math.min(Math.max(o.upto ?? o.labels.length, 0), o.labels.length);
}

/** Recorta la serie al avance pedido y, si hay fracción, interpola el último tramo. */
function visiblePoints(values: (number | null)[], upto: number, n: number): [number, number][] {
  const shown = Math.min(Math.max(upto, 0), n);
  const complete = Math.floor(shown);
  const frac = shown - complete;
  const pts: [number, number][] = [];
  for (let i = 0; i < complete && i < n; i++) {
    const v = values[i];
    if (typeof v === "number") pts.push([i, v]);
  }
  if (frac > 0 && complete >= 1 && complete < n) {
    const prev = values[complete - 1];
    const next = values[complete];
    if (typeof prev === "number" && typeof next === "number") pts.push([complete - 1 + frac, prev + (next - prev) * frac]);
  }
  return pts;
}

function categoryValues(values: (number | null)[], n: number): (number | null)[] {
  return Array.from({ length: n }, (_, i) => (typeof values[i] === "number" ? values[i]! : null));
}

function chartLabel(o: ChartOptions): string {
  if (o.signed && o.mode === "points") return "Diferencia de puntos";
  return o.mode === "position" ? "Evolución de posiciones" : "Evolución de puntos";
}

function axisBounds(o: ChartOptions): { min: number; max: number; ticks?: number[] } {
  const nums = o.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (o.mode === "position") {
    const max = Math.max(2, ...nums, o.series.length);
    const ticks = Array.from({ length: max }, (_, i) => i + 1).filter((v, _, a) => a.length <= 12 || v === 1 || v % Math.ceil(a.length / 10) === 0);
    return { min: 1, max, ticks };
  }
  if (o.signed) {
    const min = Math.min(0, ...nums, 0);
    const max = Math.max(0, ...nums, 0);
    const span = Math.max(max - min, 1);
    return { min: min - span * 0.08, max: max + span * 0.08 };
  }
  return { min: 0, max: niceMax(Math.max(0, ...nums, 0)) };
}

function buildOption(o: ChartOptions, width: number): echarts.EChartsCoreOption {
  const n = o.labels.length;
  const racing = o.upto != null;
  const upto = shownCount(o);
  const text = token("--text");
  const muted = token("--text-muted");
  const dim = token("--text-dim");
  const grid = token("--grid");
  const card = token("--card");
  const border = token("--border");
  const gold = token("--gold");
  const bg = token("--bg");
  const font = token("--font-body") || "Formula1, sans-serif";
  const bounds = axisBounds(o);
  const narrow = width < 720;
  const step = Math.max(1, o.labelStep ?? (narrow && n > 8 ? 4 : 1));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const animate = o.animate !== false && !racing && !reduce;
  const showDots = n <= 30 && !racing;
  const endLabels = !narrow || o.series.length <= 4;

  const series = o.series.map((s) => {
    const color = resolveColor(s.color);
    const ink = resolveColor(s.labelColor ?? s.color);
    const data = racing ? visiblePoints(s.values, upto, n) : categoryValues(s.values, n);
    const dash = dashOf(s.dash);
    return {
      type: "line" as const,
      name: s.name,
      data,
      showSymbol: showDots,
      symbol: "circle",
      symbolSize: 7,
      connectNulls: false,
      clip: false,
      emphasis: { focus: "series" as const, scale: 1.35 },
      blur: { lineStyle: { opacity: 0.18 }, itemStyle: { opacity: 0.18 } },
      lineStyle: { color, width: 1.8, type: dash ?? "solid", cap: "round" as const, join: "round" as const },
      itemStyle: { color, borderColor: bg, borderWidth: 2 },
      endLabel: endLabels
        ? {
            show: true,
            color: ink,
            fontFamily: font,
            fontWeight: 700,
            fontSize: 11,
            formatter: () => `${s.name.length > 14 ? `${s.name.slice(0, 13)}…` : s.name}${s.suffix ?? ""}`,
          }
        : { show: false },
      labelLayout: { moveOverlap: "shiftY" as const },
    };
  });

  const xAxis = racing
    ? {
        type: "value" as const,
        min: 0,
        max: Math.max(n - 1, 1),
        interval: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          color: dim,
          fontFamily: font,
          fontSize: 10,
          fontWeight: 600,
          formatter: (v: number) => {
            const i = Math.round(v);
            if (Math.abs(v - i) > 0.01 || i < 0 || i >= n) return "";
            if (i % step !== 0 && i !== n - 1) return "";
            return o.labels[i] ?? "";
          },
        },
      }
    : {
        type: "category" as const,
        data: o.labels,
        boundaryGap: false,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          color: dim,
          fontFamily: font,
          fontSize: 10,
          fontWeight: 600,
          interval: (index: number) => index % step === 0 || index === n - 1,
        },
      };

  return {
    animation: animate,
    animationDuration: 700,
    animationEasing: "cubicOut",
    textStyle: { fontFamily: font, color: text },
    grid: { left: 42, right: endLabels ? 78 : 16, top: 18, bottom: 36, containLabel: false },
    tooltip: {
      trigger: "axis",
      confine: true,
      backgroundColor: card,
      borderColor: border,
      borderWidth: 1,
      padding: [10, 12],
      extraCssText: "border-radius:12px;box-shadow:0 12px 32px -18px rgba(0,0,0,.7);",
      textStyle: { color: text, fontFamily: font, fontSize: 12 },
      axisPointer: { type: "line", lineStyle: { color: muted, width: 1, type: "dashed" } },
      formatter: (raw: unknown) => {
        const rows = (Array.isArray(raw) ? raw : [raw]) as { axisValue?: string | number; dataIndex?: number; seriesName?: string; value?: number | [number, number] | null; color?: string; data?: unknown }[];
        if (!rows.length) return "";
        const first = rows[0];
        const idx = racing ? Math.round(Number(Array.isArray(first.value) ? first.value[0] : first.axisValue)) : Number(first.dataIndex ?? 0);
        const title = o.titles?.[idx] ?? o.labels[idx] ?? "";
        const body = rows
          .map((row) => {
            const value = Array.isArray(row.value) ? row.value[1] : row.value;
            if (typeof value !== "number") return "";
            const shown = o.mode === "position" ? `${Math.round(value)}º` : String(Math.round(value * 10) / 10);
            return `<div style="display:flex;justify-content:space-between;gap:16px;margin-top:4px"><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${esc(String(row.color ?? muted))};margin-right:8px"></i>${esc(row.seriesName ?? "")}</span><b>${esc(shown)}</b></div>`;
          })
          .filter(Boolean)
          .join("");
        return `<div style="font-weight:700;margin-bottom:4px">${esc(title)}</div>${body}`;
      },
    },
    xAxis,
    yAxis: {
      type: "value",
      inverse: o.mode === "position",
      min: bounds.min,
      max: bounds.max,
      interval: o.mode === "position" ? 1 : undefined,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: grid, type: [3, 3] } },
      axisLabel: {
        color: dim,
        fontFamily: font,
        fontSize: 10,
        fontWeight: 600,
        formatter: (v: number) => {
          if (o.mode === "position") {
            if (bounds.ticks && !bounds.ticks.includes(v)) return "";
            return `${v}º`;
          }
          return String(v);
        },
      },
    },
    series: o.signed
      ? series.map((s, i) =>
          i === 0
            ? {
                ...s,
                markLine: {
                  silent: true,
                  symbol: "none",
                  label: { show: false },
                  lineStyle: { color: gold, width: 1 },
                  data: [{ yAxis: 0 }],
                },
              }
            : s,
        )
      : series,
  };
}

function disposeHost(el: HTMLElement): void {
  const item = live.get(el);
  if (!item) return;
  item.observer.disconnect();
  item.chart.dispose();
  live.delete(el);
}

/** Suelta el gráfico montado sobre un nodo, por ejemplo al pasar a un estado vacío. */
export function disposeChart(el: HTMLElement): void {
  disposeHost(el);
}

function mount(el: HTMLElement, options: ChartOptions): void {
  watch();
  const prev = live.get(el);
  if (prev) {
    prev.options = options;
    prev.chart.setOption(buildOption(options, el.clientWidth), true);
    prev.chart.resize();
    return;
  }
  const chart = echarts.init(el, undefined, { renderer: "canvas" });
  let lastW = el.clientWidth;
  const observer = new ResizeObserver(() => {
    const item = live.get(el);
    if (!item) return;
    item.chart.resize();
    if (Math.abs(el.clientWidth - lastW) < 2) return;
    lastW = el.clientWidth;
    item.chart.setOption(buildOption(item.options, el.clientWidth), true);
  });
  observer.observe(el);
  live.set(el, { chart, options, observer });
  chart.setOption(buildOption(options, el.clientWidth), true);
  void document.fonts?.ready.then(() => {
    if (live.get(el)?.chart === chart) chart.resize();
  });
}

function sweep(): void {
  for (const el of [...live.keys()]) {
    if (!el.isConnected) disposeHost(el);
  }
}

function repaint(): void {
  sweep();
  for (const [el, item] of live) item.chart.setOption(buildOption(item.options, el.clientWidth), true);
}

function watch(): void {
  if (watching) return;
  watching = true;
  new MutationObserver(sweep).observe(document.documentElement, { childList: true, subtree: true });
  new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-resolved", "data-theme"] });
}

class ChartHost extends HTMLElement {
  connectedCallback() {
    const id = this.dataset.chart;
    const options = id ? pending.get(id) : undefined;
    if (!options) return;
    this.setAttribute("role", "img");
    this.setAttribute("aria-label", chartLabel(options));
    mount(this, options);
  }

  disconnectedCallback() {
    disposeHost(this);
    const id = this.dataset.chart;
    if (id) pending.delete(id);
  }
}

if (!customElements.get("f1-chart")) customElements.define("f1-chart", ChartHost);

/** Contenedor del gráfico. El custom element lo monta apenas entra al DOM. */
export function lineChart(o: ChartOptions): string {
  const id = `f1c-${++seq}`;
  pending.set(id, o);
  return `<f1-chart class="chart" data-chart="${id}"></f1-chart>`;
}

/** Dibuja o actualiza un gráfico sobre un nodo ya presente, útil para la animación de la gala. */
export function paintChart(el: HTMLElement, o: ChartOptions): void {
  el.classList.add("chart");
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", chartLabel(o));
  mount(el, o);
}
