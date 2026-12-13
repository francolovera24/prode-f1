// Consenso del Paddock. No puntúa y no modifica predicciones: solo lee lo que ya está guardado.
// El índice de riesgo de cada persona usa el promedio de los demás, nunca el propio.

export type PadCategory = "drivers" | "teams";
export type PadField = "position" | "wins" | "x2";

export interface RawRanking {
  order?: string[];
  wins?: Record<string, number>;
  x2?: string | null;
}

export interface Ballot {
  userId: string;
  drivers: RawRanking;
  teams: RawRanking;
}

export interface Actual {
  position: number;
  wins: number;
}

export interface PaddockInput {
  ballots: Ballot[];
  /** Participantes con inscripción confirmada. Es el denominador de los porcentajes. */
  participantCount: number;
  driverIds: string[];
  teamIds: string[];
  raceCount: number;
  actuals: { drivers: Record<string, Actual>; teams: Record<string, Actual> };
}

export interface HeatCell {
  position: number;
  userIds: string[];
  pct: number;
}

export interface EntityConsensus {
  ref: string;
  rankedBy: number;
  avgPos: number | null;
  modePos: number[];
  modePosCount: number;
  /** Nadie repitió el mismo puesto. */
  posSplit: boolean;
  avgWins: number | null;
  modeWins: number[];
  modeWinsCount: number;
  winsSplit: boolean;
  championCount: number;
  championPct: number;
  podiumCount: number;
  podiumPct: number;
  x2Count: number;
  x2Pct: number;
  /** Porcentaje del grupo que eligió el puesto más votado. */
  consensusPct: number;
  cells: HeatCell[];
  posStdev: number | null;
}

export interface Gap {
  userId: string;
  category: PadCategory;
  ref: string;
  field: PadField;
  own: number;
  othersMean: number | null;
  /** Cuántos, contándolo a él, hicieron la misma elección. */
  support: number;
  /** Distancia al resto, de 0 a 1. */
  norm: number;
}

export interface GroupCall {
  category: PadCategory;
  ref: string;
  field: PadField;
  value: number;
  userIds: string[];
  pct: number;
  /** Distancia de esa elección respecto de quienes no la hicieron. */
  gap: number;
}

export interface RiskScore {
  userId: string;
  /** 0 a 100. Null si no hay con quién comparar. */
  index: number | null;
  rows: number;
}

export interface RealityRow {
  category: PadCategory;
  ref: string;
  actualPos: number;
  actualWins: number;
  avgPos: number;
  avgWins: number;
  modePos: number[];
  modeCount: number;
  /** Puestos que el resultado real está mejor (positivo) o peor (negativo) que el promedio del grupo. */
  posGap: number;
  winsGap: number;
}

export interface AgainstCall {
  userId: string;
  category: PadCategory;
  ref: string;
  ownPos: number;
  actualPos: number;
  othersMean: number;
  closerBy: number;
  /** Se apartó al menos dos puestos del resto y quedó más cerca del resultado. */
  risky: boolean;
}

export interface PaddockBoard {
  n: number;
  ballots: number;
  missing: number;
  drivers: EntityConsensus[];
  teams: EntityConsensus[];
  gaps: Gap[];
  calls: GroupCall[];
  risk: RiskScore[];
  reality: RealityRow[];
  against: AgainstCall[];
}

interface Pick {
  position: number;
  wins: number;
  x2: boolean;
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function stdev(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const m = mean(xs)!;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
}

function modeOf(xs: number[]): { values: number[]; count: number; split: boolean } {
  if (!xs.length) return { values: [], count: 0, split: false };
  const counts = new Map<number, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  let best = 0;
  for (const c of counts.values()) best = Math.max(best, c);
  const values = [...counts.keys()].filter((k) => counts.get(k) === best).sort((a, b) => a - b);
  const split = best === 1 && values.length > 1;
  return { values: split ? [] : values, count: best, split };
}

function picksOf(raw: RawRanking | undefined): Map<string, Pick> {
  const out = new Map<string, Pick>();
  const order = Array.isArray(raw?.order) ? raw.order.filter((x) => typeof x === "string") : [];
  const wins = raw?.wins && typeof raw.wins === "object" ? raw.wins : {};
  order.forEach((ref, i) => {
    if (out.has(ref)) return;
    const w = Number(wins[ref] ?? 0);
    out.set(ref, { position: i + 1, wins: Number.isFinite(w) ? w : 0, x2: raw?.x2 === ref });
  });
  return out;
}

function pct(count: number, n: number): number {
  return n > 0 ? (count / n) * 100 : 0;
}

function analyze(category: PadCategory, roster: string[], maps: Map<string, Pick>[], n: number): EntityConsensus[] {
  const refs = [...new Set([...roster, ...maps.flatMap((m) => [...m.keys()])])];
  const maxPos = Math.max(roster.length, ...maps.map((m) => m.size), 1);
  return refs.map((ref) => {
    const picks = maps.map((m) => m.get(ref)).filter((p): p is Pick => Boolean(p));
    const positions = picks.map((p) => p.position);
    const wins = picks.map((p) => p.wins);
    const modePos = modeOf(positions);
    const modeWins = modeOf(wins);
    const championCount = picks.filter((p) => p.position === 1).length;
    const podiumCount = picks.filter((p) => p.position <= 3).length;
    const x2Count = picks.filter((p) => p.x2).length;
    const byPos = new Map<number, string[]>();
    maps.forEach((m, i) => {
      const p = m.get(ref);
      if (!p) return;
      const list = byPos.get(p.position) ?? [];
      list.push(String(i));
      byPos.set(p.position, list);
    });
    const cells: HeatCell[] = [];
    for (let position = 1; position <= maxPos; position++) {
      const idxs = byPos.get(position) ?? [];
      cells.push({ position, userIds: idxs, pct: pct(idxs.length, n) });
    }
    return {
      ref,
      rankedBy: picks.length,
      avgPos: mean(positions),
      modePos: modePos.values,
      modePosCount: modePos.count,
      posSplit: modePos.split,
      avgWins: mean(wins),
      modeWins: modeWins.values,
      modeWinsCount: modeWins.count,
      winsSplit: modeWins.split,
      championCount,
      championPct: pct(championCount, n),
      podiumCount,
      podiumPct: pct(podiumCount, n),
      x2Count,
      x2Pct: pct(x2Count, n),
      consensusPct: pct(modePos.count, n),
      cells,
      posStdev: stdev(positions),
    };
  }).sort((a, b) => (a.avgPos ?? 999) - (b.avgPos ?? 999) || a.ref.localeCompare(b.ref));
}

function gapsFor(
  category: PadCategory,
  roster: string[],
  ballots: { userId: string; map: Map<string, Pick> }[],
  n: number,
  raceCount: number,
): Gap[] {
  const scale = Math.max(1, roster.length - 1);
  const winScale = Math.max(1, raceCount);
  const refs = [...new Set([...roster, ...ballots.flatMap((b) => [...b.map.keys()])])];
  const out: Gap[] = [];
  for (const ballot of ballots) {
    for (const ref of refs) {
      const own = ballot.map.get(ref);
      if (!own) continue;
      const others = ballots.filter((b) => b.userId !== ballot.userId).map((b) => b.map.get(ref)).filter((p): p is Pick => Boolean(p));
      const meanPos = mean(others.map((p) => p.position));
      const meanWins = mean(others.map((p) => p.wins));
      if (meanPos != null) {
        const support = ballots.filter((b) => b.map.get(ref)?.position === own.position).length;
        out.push({
          userId: ballot.userId,
          category,
          ref,
          field: "position",
          own: own.position,
          othersMean: meanPos,
          support,
          norm: Math.abs(own.position - meanPos) / scale,
        });
      }
      if (meanWins != null) {
        const support = ballots.filter((b) => b.map.get(ref)?.wins === own.wins).length;
        out.push({
          userId: ballot.userId,
          category,
          ref,
          field: "wins",
          own: own.wins,
          othersMean: meanWins,
          support,
          norm: Math.abs(own.wins - meanWins) / winScale,
        });
      }
      if (own.x2) {
        const support = ballots.filter((b) => b.map.get(ref)?.x2).length;
        out.push({
          userId: ballot.userId,
          category,
          ref,
          field: "x2",
          own: 1,
          othersMean: null,
          support,
          norm: n > 0 ? 1 - support / n : 0,
        });
      }
    }
  }
  return out;
}

function callsFrom(gaps: Gap[], n: number): GroupCall[] {
  const groups = new Map<string, GroupCall>();
  for (const g of gaps) {
    const key = `${g.category}|${g.ref}|${g.field}|${g.own}`;
    const cur = groups.get(key);
    if (cur) {
      cur.userIds.push(g.userId);
      cur.gap = Math.max(cur.gap, g.norm);
    } else {
      groups.set(key, {
        category: g.category,
        ref: g.ref,
        field: g.field,
        value: g.own,
        userIds: [g.userId],
        pct: 0,
        gap: g.norm,
      });
    }
  }
  for (const call of groups.values()) call.pct = pct(call.userIds.length, n);
  return [...groups.values()].sort((a, b) => b.userIds.length - a.userIds.length || b.gap - a.gap || a.ref.localeCompare(b.ref));
}

function riskOf(
  ballots: { userId: string; drivers: Map<string, Pick>; teams: Map<string, Pick> }[],
  driverIds: string[],
  teamIds: string[],
  raceCount: number,
): RiskScore[] {
  if (ballots.length < 2) return ballots.map((b) => ({ userId: b.userId, index: null, rows: 0 }));
  const sides: [PadCategory, string[]][] = [["drivers", driverIds], ["teams", teamIds]];
  return ballots.map((ballot) => {
    let acc = 0;
    let rows = 0;
    for (const [category, roster] of sides) {
      const scale = Math.max(1, roster.length - 1);
      const winScale = Math.max(1, raceCount);
      const refs = new Set([...roster, ...ballots.flatMap((b) => [...b[category].keys()])]);
      for (const ref of refs) {
        const own = ballot[category].get(ref);
        if (!own) continue;
        const others = ballots.filter((b) => b.userId !== ballot.userId).map((b) => b[category].get(ref)).filter((p): p is Pick => Boolean(p));
        if (!others.length) continue;
        const posTerm = Math.abs(own.position - mean(others.map((p) => p.position))!) / scale;
        const winTerm = Math.abs(own.wins - mean(others.map((p) => p.wins))!) / winScale;
        acc += (posTerm + winTerm) / 2;
        rows++;
      }
    }
    return { userId: ballot.userId, index: rows ? (acc / rows) * 100 : null, rows };
  });
}

function realityOf(rows: EntityConsensus[], actuals: Record<string, Actual>, category: PadCategory): RealityRow[] {
  const out: RealityRow[] = [];
  for (const row of rows) {
    const actual = actuals[row.ref];
    if (!actual || row.avgPos == null || row.avgWins == null) continue;
    out.push({
      category,
      ref: row.ref,
      actualPos: actual.position,
      actualWins: actual.wins,
      avgPos: row.avgPos,
      avgWins: row.avgWins,
      modePos: row.modePos,
      modeCount: row.modePosCount,
      posGap: row.avgPos - actual.position,
      winsGap: actual.wins - row.avgWins,
    });
  }
  return out;
}

function againstOf(
  category: PadCategory,
  ballots: { userId: string; map: Map<string, Pick> }[],
  actuals: Record<string, Actual>,
): AgainstCall[] {
  const out: AgainstCall[] = [];
  const refs = new Set(ballots.flatMap((b) => [...b.map.keys()]));
  for (const ref of refs) {
    const actual = actuals[ref];
    if (!actual) continue;
    for (const ballot of ballots) {
      const own = ballot.map.get(ref);
      if (!own || own.position !== actual.position) continue;
      const others = ballots.filter((b) => b.userId !== ballot.userId).map((b) => b.map.get(ref)).filter((p): p is Pick => Boolean(p));
      if (!others.length) continue;
      const othersMean = mean(others.map((p) => p.position))!;
      const mode = modeOf(others.map((p) => p.position));
      if (mode.split || mode.values.includes(actual.position)) continue;
      const closerBy = Math.abs(othersMean - actual.position) - Math.abs(own.position - actual.position);
      if (closerBy <= 0) continue;
      out.push({
        userId: ballot.userId,
        category,
        ref,
        ownPos: own.position,
        actualPos: actual.position,
        othersMean,
        closerBy,
        risky: Math.abs(own.position - othersMean) >= 2,
      });
    }
  }
  return out.sort((a, b) => b.closerBy - a.closerBy || a.ref.localeCompare(b.ref));
}

export function buildPaddock(input: PaddockInput): PaddockBoard {
  const n = Math.max(0, input.participantCount);
  const prepared = input.ballots.map((b) => ({
    userId: b.userId,
    drivers: picksOf(b.drivers),
    teams: picksOf(b.teams),
  }));
  const drivers = analyze("drivers", input.driverIds, prepared.map((b) => b.drivers), n);
  const teams = analyze("teams", input.teamIds, prepared.map((b) => b.teams), n);
  // El mapa de calor guarda índices de boleta. Los reemplazo por el id real.
  const tag = (rows: EntityConsensus[]) => {
    for (const row of rows) {
      for (const cell of row.cells) cell.userIds = cell.userIds.map((i) => prepared[Number(i)]?.userId ?? i);
    }
  };
  tag(drivers);
  tag(teams);
  const gaps = [
    ...gapsFor("drivers", input.driverIds, prepared.map((b) => ({ userId: b.userId, map: b.drivers })), n, input.raceCount),
    ...gapsFor("teams", input.teamIds, prepared.map((b) => ({ userId: b.userId, map: b.teams })), n, input.raceCount),
  ].sort((a, b) => b.norm - a.norm || b.support - a.support);
  return {
    n,
    ballots: prepared.length,
    missing: Math.max(0, n - prepared.length),
    drivers,
    teams,
    gaps,
    calls: callsFrom(gaps, n),
    risk: riskOf(prepared, input.driverIds, input.teamIds, input.raceCount),
    reality: [
      ...realityOf(drivers, input.actuals.drivers, "drivers"),
      ...realityOf(teams, input.actuals.teams, "teams"),
    ],
    against: [
      ...againstOf("drivers", prepared.map((b) => ({ userId: b.userId, map: b.drivers })), input.actuals.drivers),
      ...againstOf("teams", prepared.map((b) => ({ userId: b.userId, map: b.teams })), input.actuals.teams),
    ],
  };
}

/** La elección con más gente, y la que menos respaldo tiene (si hay empate, la más alejada del resto). */
export function spotlight(calls: GroupCall[]): { popular: GroupCall | null; lonely: GroupCall | null; popularTie: boolean; lonelyTie: boolean } {
  if (!calls.length) return { popular: null, lonely: null, popularTie: false, lonelyTie: false };
  const top = calls[0].userIds.length;
  const populars = calls.filter((c) => c.userIds.length === top);
  const low = Math.min(...calls.map((c) => c.userIds.length));
  const lonelies = calls.filter((c) => c.userIds.length === low).sort((a, b) => b.gap - a.gap);
  return {
    popular: populars[0] ?? null,
    lonely: lonelies[0] ?? null,
    popularTie: populars.length > 1,
    lonelyTie: lonelies.length > 1,
  };
}

export function mostDivisive(rows: EntityConsensus[]): EntityConsensus | null {
  const ranked = rows.filter((r) => r.posStdev != null).sort((a, b) => (b.posStdev ?? 0) - (a.posStdev ?? 0));
  return ranked[0] && (ranked[0].posStdev ?? 0) > 0 ? ranked[0] : null;
}

/** Color del mapa: del fondo de la página al dorado, según el porcentaje. */
export function heatColor(pctValue: number): string {
  const t = Math.max(0, Math.min(1, pctValue / 100));
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(20, 229)}, ${mix(22, 189)}, ${mix(28, 98)})`;
}
