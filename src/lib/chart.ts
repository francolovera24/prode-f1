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
  /** cantidad de fechas visibles (para la animación de replay) */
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
  const every = Math.ceil(n / 12);
  const xl = o.labels
    .map((l, i) => (i % every === 0 || i === n - 1 ? `<text class="axis-label" x="${x(i)}" y="${H - M.b + 20}" text-anchor="middle">${esc(l)}${o.titles?.[i] ? `<title>${esc(o.titles[i])}</title>` : ""}</text>` : ""))
    .join("");

  const lines = o.series
    .map((s) => {
      const pts: [number, number][] = [];
      let d = "";
      let pen = false;
      for (let i = 0; i < upto; i++) {
        const v = s.values[i];
        if (v === null || v === undefined) {
          pen = false;
          continue;
        }
        const p: [number, number] = [x(i), y(v)];
        d += `${pen ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`;
        pen = true;
        pts.push(p);
      }
      if (!pts.length) return "";
      const last = pts[pts.length - 1];
      const dots = pts.length <= 30 ? pts.map(([px, py]) => `<circle class="dot" cx="${px}" cy="${py}" r="3.5" fill="${s.color}"/>`).join("") : "";
      return `<g><title>${esc(s.name)}</title><path class="series" d="${d}" stroke="${s.color}"/>${dots}<text class="end-label" x="${last[0] + 9}" y="${last[1] + 4}" fill="${s.color}">${esc(s.name.length > 14 ? s.name.slice(0, 13) + "…" : s.name)}</text></g>`;
    })
    .join("");

  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.mode === "position" ? "Evolución de posiciones" : "Evolución de puntos"}">${grid}${xl}${lines}</svg>`;
}
