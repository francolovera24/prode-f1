// Comparación de dos predicciones. Los puntos salen del motor compartido (scoreRow / scoreCategory).
import {
  rankingRows,
  scoreCategory,
  scoreRow,
  type Actual,
  type Ranking,
  type RowScore,
  type Rules,
} from "../../supabase/functions/_shared/scoring.ts";

export interface ComparedSide {
  position: number | null;
  wins: number | null;
  x2: boolean;
  score: RowScore | null;
}

export interface ComparedRow {
  ref: string;
  realPosition: number | null;
  realWins: number | null;
  a: ComparedSide;
  b: ComparedSide;
  /** Puntos de A menos puntos de B. Una fila sin resultado suma 0. */
  diff: number;
}

export interface CategoryCompare {
  rows: ComparedRow[];
  aPoints: number;
  bPoints: number;
  aExactPositions: number;
  bExactPositions: number;
  aExactWins: number;
  bExactWins: number;
  /** Puntos extra que sumó el X2 (el total duplicado menos la base). */
  aX2: number;
  bX2: number;
  aRows: number;
  bRows: number;
  ties: number;
}

const none = (): ComparedSide => ({ position: null, wins: null, x2: false, score: null });

/** Acepta el jsonb guardado y descarta una predicción mal formada. */
export function asRanking(raw: unknown): Ranking | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Ranking>;
  if (!Array.isArray(r.order) || r.order.some((x) => typeof x !== "string")) return undefined;
  const wins = r.wins && typeof r.wins === "object" ? r.wins : {};
  return { order: [...r.order], wins, x2: typeof r.x2 === "string" ? r.x2 : null };
}

function pointsOf(side: ComparedSide): number {
  return side.score?.total ?? 0;
}

export function compareCategory(a: Ranking | undefined, b: Ranking | undefined, actuals: Actual[], rules: Rules): CategoryCompare {
  const aRows = new Map(rankingRows(a).map((row) => [row.ref, row]));
  const bRows = new Map(rankingRows(b).map((row) => [row.ref, row]));
  const actualMap = new Map(actuals.map((row) => [row.ref, row]));
  const refs = [...new Set([...actualMap.keys(), ...aRows.keys(), ...bRows.keys()])];
  refs.sort((x, y) => {
    const px = actualMap.get(x)?.position ?? 1000 + (aRows.get(x)?.position ?? 500);
    const py = actualMap.get(y)?.position ?? 1000 + (aRows.get(y)?.position ?? 500);
    return px - py || x.localeCompare(y);
  });

  const sideOf = (map: Map<string, ReturnType<typeof rankingRows>[number]>, ref: string, actual: Actual | undefined): ComparedSide => {
    const predicted = map.get(ref);
    if (!predicted) return none();
    return {
      position: predicted.position,
      wins: predicted.wins,
      x2: predicted.x2,
      score: actual ? scoreRow(predicted, actual, rules) : null,
    };
  };

  const rows = refs.map((ref) => {
    const actual = actualMap.get(ref);
    const left = sideOf(aRows, ref, actual);
    const right = sideOf(bRows, ref, actual);
    return {
      ref,
      realPosition: actual?.position ?? null,
      realWins: actual?.wins ?? null,
      a: left,
      b: right,
      diff: pointsOf(left) - pointsOf(right),
    };
  });

  const aCat = scoreCategory(a, actuals, rules);
  const bCat = scoreCategory(b, actuals, rules);
  const bonus = (key: "a" | "b") => rows.reduce((sum, row) => {
    const side = row[key];
    return sum + (side.x2 && side.score ? side.score.total - side.score.base : 0);
  }, 0);

  let aWon = 0;
  let bWon = 0;
  let ties = 0;
  for (const row of rows) {
    const delta = pointsOf(row.a) - pointsOf(row.b);
    if (delta > 0) aWon++;
    else if (delta < 0) bWon++;
    else ties++;
  }

  return {
    rows,
    aPoints: aCat.points,
    bPoints: bCat.points,
    aExactPositions: aCat.exactPositions,
    bExactPositions: bCat.exactPositions,
    aExactWins: aCat.exactWins,
    bExactWins: bCat.exactWins,
    aX2: bonus("a"),
    bX2: bonus("b"),
    aRows: aWon,
    bRows: bWon,
    ties,
  };
}
