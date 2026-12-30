import { DEFAULT_RULES, type Prediction, type Rules } from "../../supabase/functions/_shared/scoring.ts";
import { accentOf, bindIdentities, loadTitles, type TitleRecord } from "./marks";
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
  /** Oculta todos los puntos de la temporada y cierra el diario. */
  conceal_finale?: boolean;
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
  /** La vista pública no muestra puntos de esta temporada. */
  sealed?: boolean;
  sealedLabels?: string[];
}

export const PROFILE_FIELDS = "id, display_name, avatar_url, favorite_team, favorite_driver, tagline, bio, chart_color, race_number, role, theme";

const META_KEY = "f1prode-season-v1";
const PACK_KEY = "f1prode-pack-v1";
const ME_KEY = "f1prode-me-v1";

export function rememberProfile(me: Profile) {
  writeJson(ME_KEY, me);
}

export function cachedProfile(id: string): Profile | null {
  const me = readJson<Profile>(ME_KEY);
  return me?.id === id ? me : null;
}

export function clearProfileCache() {
  try {
    sessionStorage.removeItem(ME_KEY);
  } catch {
    /* sessionStorage no disponible */
  }
}

interface SeasonMeta {
  active: Season | null;
  hasActive: boolean;
  years: Record<string, Season>;
}

interface SeasonPack {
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
  profiles: Profile[];
  titles: TitleRecord[];
}

let metaToken = 0;
let packToken = 0;

function readJson<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* la pestaña puede rechazar el guardado; la página sigue con los datos en memoria */
  }
}

/** Borra la temporada guardada en esta pestaña. La próxima pantalla la vuelve a pedir. */
export function clearSeasonCache() {
  metaToken += 1;
  packToken += 1;
  try {
    sessionStorage.removeItem(META_KEY);
    sessionStorage.removeItem(PACK_KEY);
  } catch {
    /* sessionStorage no disponible */
  }
}

function readMeta(): SeasonMeta {
  return readJson<SeasonMeta>(META_KEY) ?? { active: null, hasActive: false, years: {} };
}

function cachedSeason(key: string): Season | null | undefined {
  const meta = readMeta();
  if (key === "active") return meta.hasActive ? meta.active : undefined;
  return meta.years[key];
}

function storeMeta(key: string, season: Season | null, token: number) {
  if (token !== metaToken) return;
  const meta = readMeta();
  if (key === "active") {
    meta.active = season;
    meta.hasActive = true;
  }
  if (season) meta.years[String(season.year)] = season;
  writeJson(META_KEY, meta);
}

async function pullSeason(asked: number): Promise<Season | null> {
  const q = sb.from("seasons").select("*");
  const res = asked ? await q.eq("year", asked).maybeSingle() : await q.eq("is_active", true).maybeSingle();
  return must(res) as Season | null;
}

/** Temporada pedida con ?temporada=AAAA o, si no, la activa. En la misma pestaña se reutiliza y se actualiza detrás. */
export async function getSeason(opts?: { fresh?: boolean }): Promise<Season | null> {
  const asked = Number(new URLSearchParams(location.search).get("temporada"));
  const key = asked ? String(asked) : "active";
  if (!opts?.fresh) {
    const hit = cachedSeason(key);
    if (hit !== undefined) {
      const token = metaToken;
      void pullSeason(asked).then((season) => storeMeta(key, season, token)).catch(() => {});
      return hit;
    }
  }
  const token = ++metaToken;
  const season = await pullSeason(asked);
  storeMeta(key, season, token);
  return season;
}

function hydrate(pack: SeasonPack): SeasonData {
  bindIdentities(pack.profiles, pack.teams, pack.titles);
  return {
    season: pack.season,
    races: pack.races,
    drivers: pack.drivers,
    teams: pack.teams,
    standings: pack.standings,
    rules: pack.rules,
    sync: pack.sync,
    prode: pack.prode,
    history: pack.history,
    enrollments: pack.enrollments,
    profiles: new Map(pack.profiles.map((p) => [p.id, p])),
  };
}

async function pullPack(season: Season): Promise<SeasonPack> {
  const year = season.year;
  const [races, drivers, teams, standings, rules, sync, prode, history, enrollments, profiles, titleRows] = await Promise.all([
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
    loadTitles(),
  ]);
  const ruleRow = must(rules) as RulesRow | null;
  const people = must(profiles) as Profile[];
  const squads = (must(teams) as Team[]).filter((t) => t.active);
  return {
    season,
    races: must(races) as Race[],
    drivers: (must(drivers) as DriverRow[]).sort((a, b) => (a.team_name ?? "").localeCompare(b.team_name ?? "") || a.driver_number - b.driver_number),
    teams: squads,
    standings: (must(standings) as StandingRow[]).map((s) => ({ ...s, points: Number(s.points) })),
    rules: ruleRow ? { ...DEFAULT_RULES, ...ruleRow } : { ...DEFAULT_RULES, tiebreakers: null, locked: false },
    sync: must(sync) as SyncState | null,
    prode: must(prode) as ProdeRow[],
    history: must(history) as HistoryRow[],
    enrollments: must(enrollments) as PublicEnrollment[],
    profiles: people,
    titles: titleRows,
  };
}

function storePack(year: number, pack: SeasonPack, token: number) {
  if (token !== packToken) return;
  const all = readJson<Record<string, SeasonPack>>(PACK_KEY) ?? {};
  all[String(year)] = pack;
  writeJson(PACK_KEY, all);
}

/** Datos de la temporada. Si esta pestaña ya los tiene, la vista se arma al instante y la copia se renueva detrás. */
export async function loadSeason(season: Season, opts?: { fresh?: boolean }): Promise<SeasonData> {
  const saved = readJson<Record<string, SeasonPack>>(PACK_KEY)?.[String(season.year)];
  const sameSeal = Boolean(saved?.season.conceal_finale) === Boolean(season.conceal_finale);
  if (saved && sameSeal && !opts?.fresh) {
    try {
      const view = hydrate(saved);
      const token = packToken;
      void pullPack(season).then((pack) => storePack(season.year, pack, token)).catch(() => {});
      return view;
    } catch {
      /* copia dañada: se pide de nuevo */
    }
  }
  const token = ++packToken;
  const pack = await pullPack(season);
  storePack(season.year, pack, token);
  return hydrate(pack);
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

/** Predicciones confirmadas para el cara a cara, también con las inscripciones abiertas. */
export async function loadH2H(year: number): Promise<{ user_id: string; drivers: Prediction["drivers"]; teams: Prediction["teams"] }[]> {
  return must(await sb.rpc("h2h_board", { p_season: year })) as { user_id: string; drivers: Prediction["drivers"]; teams: Prediction["teams"] }[];
}

// ---------- Reglas de la temporada (mismo criterio que season_open en la base) ----------

export const validRaces = (races: Race[]) => races.filter((r) => r.status !== "cancelada");

/** Vista pública: si el administrador ocultó los puntos, no queda tabla, gráfico ni historial. */
export function sealPublic(d: SeasonData): SeasonData {
  if (!d.season.conceal_finale) return { ...d, sealed: false, sealedLabels: [] };
  return { ...d, prode: [], history: [], sealed: true, sealedLabels: [] };
}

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

/** Color de la escudería favorita. Sin escudería, un gris neutro. El índice queda por compatibilidad. */
export function personColour(p: Profile | undefined, _index: number): string {
  return accentOf(p?.id);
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
