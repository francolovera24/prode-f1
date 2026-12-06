// Motor de puntuación y validaciones del prode.
// Lo usan las Edge Functions (Deno) y la web (esbuild): no puede importar nada.

export type Category = "drivers" | "teams";

export interface Rules {
  position_exact: number;
  position_near: number;
  wins_exact: number;
  wins_near: number;
  x2_required: boolean;
  enforce_team_wins: boolean;
}

export const DEFAULT_RULES: Rules = {
  position_exact: 3,
  position_near: 1,
  wins_exact: 5,
  wins_near: 2,
  x2_required: false,
  enforce_team_wins: true,
};

/** Orden predicho de un campeonato. Pilotos: id = número; constructores: id = nombre del equipo. */
export interface Ranking {
  /** order[0] es el campeón predicho */
  order: string[];
  wins: Record<string, number>;
  x2: string | null;
}

export interface Prediction {
  drivers: Ranking;
  teams: Ranking;
}

export interface Actual {
  ref: string;
  position: number;
  wins: number;
}

export interface RowScore {
  positionPoints: number;
  winsPoints: number;
  base: number;
  total: number;
  posDiff: number;
  winDiff: number;
  exactPosition: boolean;
  exactWin: boolean;
}

export function scoreRow(prediction: { position: number; wins: number; x2: boolean }, actual: { position: number; wins: number }, rules: Rules): RowScore {
  const posDiff = Math.abs(prediction.position - actual.position);
  const positionPoints = posDiff === 0 ? rules.position_exact : posDiff === 1 ? rules.position_near : 0;
  const actualWins = Number(actual.wins) || 0;
  const winDiff = Math.abs((Number(prediction.wins) || 0) - actualWins);
  const winsPoints = actualWins === 0 ? 0 : winDiff === 0 ? rules.wins_exact : winDiff === 1 ? rules.wins_near : 0;
  const base = positionPoints + winsPoints;
  return {
    positionPoints,
    winsPoints,
    base,
    total: prediction.x2 ? base * 2 : base,
    posDiff,
    winDiff,
    exactPosition: posDiff === 0,
    exactWin: actualWins > 0 && winDiff === 0,
  };
}

export interface PredictedRow {
  ref: string;
  position: number;
  wins: number;
  x2: boolean;
}

export function rankingRows(r: Ranking | undefined | null): PredictedRow[] {
  if (!r) return [];
  return r.order.map((ref, i) => ({ ref, position: i + 1, wins: r.wins[ref] ?? 0, x2: r.x2 === ref }));
}

export interface CategoryTotals {
  points: number;
  exactPositions: number;
  exactWins: number;
  positionError: number;
  winsError: number;
  x2Hits: number;
}

export function scoreCategory(r: Ranking | undefined | null, actuals: Actual[], rules: Rules): CategoryTotals {
  const map = new Map(actuals.map((a) => [a.ref, a]));
  const totals: CategoryTotals = { points: 0, exactPositions: 0, exactWins: 0, positionError: 0, winsError: 0, x2Hits: 0 };
  for (const p of rankingRows(r)) {
    const actual = map.get(p.ref);
    if (!actual) continue; // una entidad que no está en los resultados reales no puntúa
    const s = scoreRow(p, actual, rules);
    totals.points += s.total;
    if (s.exactPosition) totals.exactPositions++;
    if (s.exactWin) totals.exactWins++;
    totals.positionError += s.posDiff;
    totals.winsError += s.winDiff;
    if (p.x2 && s.total > 0) totals.x2Hits++;
  }
  return totals;
}

export interface RankedFields {
  total_points: number;
  exact_positions: number;
  exact_wins: number;
  position_error: number;
  wins_error: number;
}

/** Desempate: puntos ↓, posiciones exactas ↓, victorias acertadas ↓, error en posiciones ↑, error en victorias ↑ */
export function compareEntries(a: RankedFields, b: RankedFields): number {
  return (
    b.total_points - a.total_points ||
    b.exact_positions - a.exact_positions ||
    b.exact_wins - a.exact_wins ||
    a.position_error - b.position_error ||
    a.wins_error - b.wins_error
  );
}

/** Ordena y asigna posiciones; si el empate persiste, la posición es compartida. */
export function rankEntries<T extends RankedFields>(entries: T[]): (T & { position: number })[] {
  const sorted = [...entries].sort(compareEntries);
  let position = 0;
  let previous: T | null = null;
  return sorted.map((entry, index) => {
    if (!previous || compareEntries(previous, entry) !== 0) position = index + 1;
    previous = entry;
    return { ...entry, position };
  });
}

// ---------- Validaciones de la inscripción ----------

export interface ValidationContext {
  driverIds: string[];
  teamIds: string[];
  /** Equipo de cada piloto (id de piloto → nombre del equipo) */
  driverTeam: Record<string, string | null>;
  /** Carreras del calendario, sin contar las canceladas */
  raceCount: number;
  rules: Rules;
}

const LABEL: Record<Category, string> = { drivers: "Pilotos", teams: "Constructores" };

/** Victorias de cada constructor según las victorias predichas de sus pilotos */
export function teamWinsFromDrivers(drivers: Ranking, driverTeam: Record<string, string | null>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of drivers.order) {
    const team = driverTeam[id];
    if (team) out[team] = (out[team] ?? 0) + (drivers.wins[id] ?? 0);
  }
  return out;
}

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

function parseRanking(raw: unknown, c: Category, ids: string[], raceCount: number): Ranking | string {
  if (!raw || typeof raw !== "object") return `${LABEL[c]}: falta la predicción.`;
  const r = raw as Partial<Ranking>;
  if (!Array.isArray(r.order) || !r.order.every((x) => typeof x === "string")) return `${LABEL[c]}: el orden no es válido.`;
  const valid = new Set(ids);
  if (r.order.some((x) => !valid.has(x))) return `${LABEL[c]}: hay entradas que no están en la grilla de la temporada.`;
  if (new Set(r.order).size !== r.order.length) return `${LABEL[c]}: hay posiciones repetidas.`;
  const wins: Record<string, number> = {};
  const rawWins = (r.wins && typeof r.wins === "object" ? r.wins : {}) as Record<string, unknown>;
  for (const id of r.order) {
    const w = rawWins[id] ?? 0;
    if (!isInt(w) || w < 0 || w > Math.max(raceCount, 0)) {
      return `${LABEL[c]}: las victorias tienen que ser números enteros entre 0 y ${Math.max(raceCount, 0)}.`;
    }
    wins[id] = w;
  }
  const x2 = r.x2 ?? null;
  if (x2 !== null && (typeof x2 !== "string" || !r.order.includes(x2))) return `${LABEL[c]}: el X2 no es válido.`;
  return { order: [...r.order], wins, x2 };
}

/** Chequea la forma (sirve para guardar borradores incompletos). Devuelve la predicción limpia o un error. */
export function sanitizePrediction(raw: unknown, ctx: ValidationContext): Prediction | string {
  if (!raw || typeof raw !== "object") return "La predicción no es válida.";
  const p = raw as Partial<Prediction>;
  const drivers = parseRanking(p.drivers, "drivers", ctx.driverIds, ctx.raceCount);
  if (typeof drivers === "string") return drivers;
  const teams = parseRanking(p.teams, "teams", ctx.teamIds, ctx.raceCount);
  if (typeof teams === "string") return teams;
  return { drivers, teams };
}

/** Todas las reglas para confirmar la inscripción. Lista vacía = todo bien. */
export function validatePrediction(raw: unknown, ctx: ValidationContext): string[] {
  const errors: string[] = [];
  if (!ctx.driverIds.length) errors.push("Pilotos: la grilla de la temporada todavía no está cargada.");
  if (!ctx.teamIds.length) errors.push("Constructores: la grilla de la temporada todavía no está cargada.");
  if (ctx.raceCount <= 0) errors.push("El calendario de la temporada todavía no está publicado.");
  if (errors.length) return errors;

  const parsed = sanitizePrediction(raw, ctx);
  if (typeof parsed === "string") return [parsed];

  for (const c of ["drivers", "teams"] as Category[]) {
    const r = parsed[c];
    const ids = c === "drivers" ? ctx.driverIds : ctx.teamIds;
    const noun = c === "drivers" ? "pilotos" : "constructores";
    if (r.order.length !== ids.length) errors.push(`${LABEL[c]}: tenés que ordenar a los ${ids.length} ${noun} (llevás ${r.order.length}).`);
    const sum = r.order.reduce((a, id) => a + (r.wins[id] ?? 0), 0);
    if (sum !== ctx.raceCount) {
      errors.push(`${LABEL[c]}: las victorias suman ${sum} y tienen que sumar ${ctx.raceCount}, una por cada carrera del calendario.`);
    }
    if (ctx.rules.x2_required && !r.x2) errors.push(`${LABEL[c]}: tenés que elegir un X2.`);
  }

  if (ctx.rules.enforce_team_wins) {
    const expected = teamWinsFromDrivers(parsed.drivers, ctx.driverTeam);
    for (const team of ctx.teamIds) {
      const got = parsed.teams.wins[team] ?? 0;
      const want = expected[team] ?? 0;
      if (got !== want) errors.push(`Constructores: ${team} tiene ${got} victorias pero sus pilotos suman ${want}.`);
    }
  }
  return errors;
}
