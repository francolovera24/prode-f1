// Adaptador de la API pública OpenF1 (sin clave, datos desde 2023).
const API = "https://api.openf1.org/v1";

export interface Session {
  session_key: number;
  meeting_key: number;
  session_name: string;
  session_type: string;
  date_start: string;
  date_end: string | null;
  country_name: string;
  location: string;
  circuit_short_name: string | null;
  is_cancelled?: boolean;
}
export interface Meeting { meeting_key: number; meeting_name: string; country_name: string }
export interface Driver {
  driver_number: number;
  name_acronym: string;
  full_name: string;
  first_name: string | null;
  last_name: string | null;
  team_name: string | null;
  team_colour: string | null;
  country_code?: string | null;
}
export interface ResultRow { driver_number: number; position: number | null; dnf: boolean; dns?: boolean; dsq?: boolean }
export interface DriverStanding { driver_number: number; position_current: number | null; points_current: number | null }
export interface TeamStanding { team_name: string; position_current: number | null; points_current: number | null }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;
const GAP_MS = 350; // el plan gratis admite ~3 requests por segundo

export async function get<T>(endpoint: string, params: Record<string, string | number>): Promise<T[]> {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  for (let attempt = 1; attempt <= 5; attempt++) {
    const wait = lastCall + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const res = await fetch(`${API}/${endpoint}?${qs}`);
    if (res.status === 404) return []; // OpenF1 devuelve 404 cuando no hay datos
    if (res.status === 429) {
      if (attempt === 5) break;
      const retry = Number(res.headers.get("Retry-After"));
      await sleep(Number.isFinite(retry) && retry > 0 ? retry * 1000 : 1500 * attempt);
      continue;
    }
    if (!res.ok) throw new Error(`OpenF1 respondió ${res.status} en /${endpoint}`);
    const data = await res.json();
    return Array.isArray(data) ? (data as T[]) : [];
  }
  throw new Error("OpenF1 está limitando las consultas. Probá de nuevo en un minuto.");
}

export function gpName(meetingName: string | undefined, country: string): string {
  const base = (meetingName ?? country).replace(/\s*Grand Prix$/i, "").trim();
  return `Gran Premio de ${base}`;
}

export interface ClassifiedDriver {
  position: number | null;
  driver_number: number;
  dnf: boolean;
  dns: boolean;
  dsq: boolean;
}

/** Orden de llegada completo: clasificados por posición y, al final, quienes no terminaron. */
export function classificationOf(rows: ResultRow[]): ClassifiedDriver[] {
  return rows
    .filter((r) => Number.isInteger(r.driver_number))
    .map((r) => ({
      position: typeof r.position === "number" ? r.position : null,
      driver_number: r.driver_number,
      dnf: Boolean(r.dnf),
      dns: Boolean(r.dns),
      dsq: Boolean(r.dsq),
    }))
    .sort((a, b) => {
      if (a.position == null && b.position == null) return a.driver_number - b.driver_number;
      if (a.position == null) return 1;
      if (b.position == null) return -1;
      return a.position - b.position;
    });
}

/** Ganador válido y podio de una carrera, o null si todavía no está publicado */
export function toResult(rows: ResultRow[]) {
  const ok = rows.filter((r) => typeof r.position === "number").sort((a, b) => (a.position as number) - (b.position as number));
  const winner = ok[0];
  if (!winner || winner.position !== 1 || winner.dnf || winner.dns || winner.dsq || ok.length < 3) return null;
  return { p1: ok[0].driver_number, p2: ok[1].driver_number, p3: ok[2].driver_number, dnfs: rows.filter((r) => r.dnf).length };
}
