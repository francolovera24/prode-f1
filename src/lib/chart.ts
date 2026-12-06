import { esc } from "./ui";

export interface Series {
  id: string;
  name: string;
  color: string;
  values: (number | null)[];
}

export interface ChartOptions {
  labels: string[];
  titles?: string[];
  series: Series[];
  mode: "position" | "points";
  /** Fechas visibles. Un decimal dibuja el tramo hacia la fecha siguiente. */
  upto?: number;
}

const W = 960;
const H = 380;
const M = { l: 44, r: 120, t: 18, b: 44 };

function niceMax(v: number): number {
  if (v <= 10) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

/** Gráfico de líneas en SVG puro: posición (1 arriba) o puntos acumulados */
export function lineChart(o: ChartOptions): string {
  const n = o.labels.length;
  const upto = Math.min(o.upto ?? n, n);
  const iw = W - M.l - M.r;
  const ih = H - M.t - M.b;
  const x = (i: number) => M.l + (n <= 1 ? iw / 2 : (i * iw) / (n - 1));
  const all = o.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const maxPos = Math.max(2, ...all, o.series.length);
  const maxPts = niceMax(Math.max(0, ...all));
  const y = o.mode === "position" ? (v: number) => M.t + ((v - 1) * ih) / (maxPos - 1) : (v: number) => M.t + ih - (v * ih) / maxPts;

  const ticks = o.mode === "position" ? Array.from({ length: maxPos }, (_, i) => i + 1).filter((v, _, a) => a.length <= 12 || v === 1 || v % Math.ceil(a.length / 10) === 0) : [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * maxPts));
  const grid = ticks
    .map((t) => `<line class="grid-line" x1="${M.l}" x2="${W - M.r}" y1="${y(t)}" y2="${y(t)}"/><text class="axis-label" x="${M.l - 10}" y="${y(t) + 3.5}" text-anchor="end">${o.mode === "position" ? `${t}º` : t}</text>`)
    .join("");
  const xl = o.labels
    .map((l, i) => `<text class="axis-label x-label" x="${x(i)}" y="${H - M.b + 20}" text-anchor="middle">${esc(l)}${o.titles?.[i] ? `<title>${esc(o.titles[i])}</title>` : ""}</text>`)
    .join("");

  const shown = Math.min(Math.max(upto, 0), n);
  const complete = Math.floor(shown);
  const frac = shown - complete;
  const lines = o.series
    .map((s) => {
      const pts: [number, number][] = [];
      let d = "";
      let pen = false;
      const pointAt = (i: number, v: number): [number, number] => [x(i), y(v)];
      for (let i = 0; i < complete && i < n; i++) {
        const v = s.values[i];
        if (v === null || v === undefined) {
          pen = false;
          continue;
        }
        const p = pointAt(i, v);
        d += `${pen ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`;
        pen = true;
        pts.push(p);
      }
      let head = pts[pts.length - 1];
      if (frac > 0 && complete >= 1 && complete < n) {
        const prev = s.values[complete - 1];
        const next = s.values[complete];
        if (typeof prev === "number" && typeof next === "number" && head) {
          const b = pointAt(complete, next);
          head = [head[0] + (b[0] - head[0]) * frac, head[1] + (b[1] - head[1]) * frac];
          d += `L${head[0].toFixed(1)},${head[1].toFixed(1)}`;
        }
      }
      if (!head) return "";
      const dots = pts.length <= 30 ? pts.map(([px, py]) => `<circle class="dot" cx="${px}" cy="${py}" r="3.5" fill="${s.color}"/>`).join("") : "";
      const tip = frac > 0 ? `<circle class="dot" cx="${head[0].toFixed(1)}" cy="${head[1].toFixed(1)}" r="4.5" fill="${s.color}"/>` : "";
      return `<g><title>${esc(s.name)}</title><path class="series" d="${d}" stroke="${s.color}"/>${dots}${tip}<text class="end-label" x="${head[0] + 9}" y="${head[1] + 4}" fill="${s.color}">${esc(s.name.length > 14 ? s.name.slice(0, 13) + "…" : s.name)}</text></g>`;
    })
    .join("");

  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.mode === "position" ? "Evolución de posiciones" : "Evolución de puntos"}">${grid}${xl}${lines}</svg>`;
}
