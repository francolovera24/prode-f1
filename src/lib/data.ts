import { DEFAULT_RULES, type Prediction, type Rules } from "../../supabase/functions/_shared/scoring.ts";
import { must, sb } from "./sb";

export interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  favorite_team: string | null;
  favorite_driver: string | null;
  tagline: string | null;
  bio: string | null;
  chart_color: string;
  race_number: number | null;
  role: "admin" | "user";
  theme: "dark" | "light" | "auto";
}

export type SeasonStatus = "pretemporada" | "inscripciones" | "cerrada" | "en_curso" | "finalizada";

export interface Season {
  year: number;
  name: string;
  status: SeasonStatus;
  is_active: boolean;
  enrollment_open_date: string | null;
  enrollment_close_date: string | null;
  scoring_locked: boolean;
  notes: string | null;
}

export interface Race {
  session_key: number;
  season: number;
  name: string;
  location: string;
  circuit: string | null;
  country: string | null;
  date_start: string;
  date_end: string | null;
  sprint: boolean;
  status: "programada" | "disputada" | "cancelada";
  round: number | null;
}

export interface DriverRow {
  driver_number: number;
  acronym: string;
  full_name: string;
  team_name: string | null;
  team_colour: string | null;
  country_code: string | null;
}

export interface Team {
  name: string;
  colour: string | null;
  active: boolean;
}

export interface StandingRow {
  kind: "driver" | "team";
  entry: string;
  position: number;
  points: number;
  wins: number;
  round: number;
}

export interface ProdeRow {
  user_id: string;
  position: number;
  driver_points: number;
  team_points: number;
  total_points: number;
  exact_positions: number;
  exact_wins: number;
  position_error: number;
  wins_error: number;
  movement: number;
  x2_hits: number;
  races_counted: number;
}

export interface HistoryRow {
  user_id: string;
  round: number;
  race_name: string | null;
  position: number;
  total_points: number;
  driver_points: number;
  team_points: number;
}

export interface SyncState {
  status: "never" | "ok" | "error";
  last_success_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  last_processed_round: number;
  last_processed_race: string | null;
  next_race: string | null;
  next_race_date: string | null;
  provisional: boolean;
  standings_manual?: boolean;
}

export interface RulesRow extends Rules {
  tiebreakers: string | null;
  locked: boolean;
}

export interface PublicEnrollment {
  user_id: string;
  status: "confirmada";
  confirmed_at: string | null;
}

export interface SeasonData {
  season: Season;
  races: Race[];
  drivers: DriverRow[];
  teams: Team[];
  standings: StandingRow[];
  rules: RulesRow;
  sync: SyncState | null;
  prode: ProdeRow[];
  history: HistoryRow[];
  enrollments: PublicEnrollment[];
  profiles: Map<string, Profile>;
}

export const PROFILE_FIELDS = "id, display_name, avatar_url, favorite_team, favorite_driver, tagline, bio, chart_color, race_number, role, theme";

/** Temporada pedida con ?temporada=AAAA o, si no, la activa */
export async function getSeason(): Promise<Season | null> {
  const asked = Number(new URLSearchParams(location.search).get("temporada"));
  const q = sb.from("seasons").select("*");
  const res = asked ? await q.eq("year", asked).maybeSingle() : await q.eq("is_active", true).maybeSingle();
  return must(res) as Season | null;
}

export async function loadSeason(season: Season): Promise<SeasonData> {
  const year = season.year;
  const [races, drivers, teams, standings, rules, sync, prode, history, enrollments, profiles] = await Promise.all([
    sb.from("races").select("*").eq("season", year).eq("kind", "Race").order("date_start"),
    sb.from("drivers").select("driver_number, acronym, full_name, team_name, team_colour, country_code").eq("season", year),
    sb.from("teams").select("name, colour, active").eq("season", year).order("name"),
    sb.from("standings").select("kind, entry, position, points, wins, round").eq("season", year).order("position"),
    sb.from("rule_configs").select("*").eq("season", year).maybeSingle(),
    sb.from("sync_state").select("*").eq("season", year).maybeSingle(),
    sb.from("prode_standings").select("*").eq("season", year).order("position"),
    sb.from("standing_history").select("user_id, round, race_name, position, total_points, driver_points, team_points").eq("season", year).order("round"),
    sb.rpc("public_enrollments", { p_season: year }),
    sb.from("profiles").select(PROFILE_FIELDS),
  ]);
  const ruleRow = must(rules) as RulesRow | null;
  return {
    season,
    races: must(races) as Race[],
    drivers: (must(drivers) as DriverRow[]).sort((a, b) => (a.team_name ?? "").localeCompare(b.team_name ?? "") || a.driver_number - b.driver_number),
    teams: (must(teams) as Team[]).filter((t) => t.active),
    standings: (must(standings) as StandingRow[]).map((s) => ({ ...s, points: Number(s.points) })),
    rules: ruleRow ? { ...DEFAULT_RULES, ...ruleRow } : { ...DEFAULT_RULES, tiebreakers: null, locked: false },
    sync: must(sync) as SyncState | null,
    prode: must(prode) as ProdeRow[],
    history: must(history) as HistoryRow[],
    enrollments: must(enrollments) as PublicEnrollment[],
    profiles: new Map((must(profiles) as Profile[]).map((p) => [p.id, p])),
  };
}

export async function loadPredictions(year: number, userId?: string): Promise<(Prediction & { user_id: string; updated_at: string })[]> {
  let q = sb.from("season_predictions").select("user_id, drivers, teams, updated_at").eq("season", year);
  if (userId) q = q.eq("user_id", userId);
  return must(await q) as (Prediction & { user_id: string; updated_at: string })[];
}

/** Predicciones confirmadas del Paddock. La función no devuelve filas mientras la temporada está abierta. */
export async function loadPaddock(year: number): Promise<{ user_id: string; drivers: Prediction["drivers"]; teams: Prediction["teams"] }[]> {
  return must(await sb.rpc("paddock_board", { p_season: year })) as { user_id: string; drivers: Prediction["drivers"]; teams: Prediction["teams"] }[];
}

// ---------- Reglas de la temporada (mismo criterio que season_open en la base) ----------

export const validRaces = (races: Race[]) => races.filter((r) => r.status !== "cancelada");

export function closeAt(d: { season: Season; races: Race[] }): Date | null {
  const first = validRaces(d.races)[0];
  const times = [d.season.enrollment_close_date, first?.date_start].filter((x): x is string => Boolean(x)).map((x) => Date.parse(x));
  return times.length ? new Date(Math.min(...times)) : null;
}

export function isOpen(d: { season: Season; races: Race[] }): boolean {
  if (!["pretemporada", "inscripciones"].includes(d.season.status)) return false;
  const close = closeAt(d);
  return !close || Date.now() < close.getTime();
}

export function seasonBadge(d: { season: Season; races: Race[] }): { label: string; kind: string } {
  const s = d.season.status;
  if (s === "finalizada") return { label: "Campeonato finalizado", kind: "chip-gold" };
  if (s === "en_curso") return { label: "Campeonato en curso", kind: "chip-red" };
  if (s === "cerrada" || !isOpen(d)) return { label: "Inscripciones cerradas", kind: "" };
  if (s === "inscripciones") return { label: "Inscripciones abiertas", kind: "chip-green" };
  return { label: "Pretemporada", kind: "" };
}

export const colourOf = (c: string | null | undefined) => (c ? (c.startsWith("#") ? c : `#${c}`) : "#8A8F98");

export const PALETTE = ["#F12C38", "#E5BD62", "#C4CFDB", "#C98B60", "#27F4D2", "#7B8CFF", "#FF8000", "#52E252"];

export function personColour(p: Profile | undefined, index: number): string {
  const c = p?.chart_color;
  return c && c.toUpperCase() !== "#F12C38" ? c : PALETTE[index % PALETTE.length];
}

export function driverLabel(drivers: DriverRow[], id: string): { name: string; short: string; team: string | null; colour: string } {
  const d = drivers.find((x) => String(x.driver_number) === id);
  return d
    ? { name: d.full_name, short: d.acronym, team: d.team_name, colour: colourOf(d.team_colour) }
    : { name: `Piloto #${id}`, short: `#${id}`, team: null, colour: colourOf(null) };
}

export function teamColour(teams: Team[], name: string): string {
  return colourOf(teams.find((t) => t.name === name)?.colour);
}

export const confirmedIds = (d: SeasonData) => d.enrollments.filter((e) => e.status === "confirmada").map((e) => e.user_id);
