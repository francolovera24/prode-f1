// Sincronización con OpenF1 y recálculo de la tabla del prode. Todo idempotente.
import { type Db, must } from "./http.ts";
import { countryCode } from "./identity.ts";
import { classificationOf, get, gpName, toResult, type Driver, type DriverStanding, type Meeting, type ResultRow, type Session, type TeamStanding } from "./openf1.ts";
import { DEFAULT_RULES, rankEntries, scoreCategory, type Actual, type Prediction, type Rules, type ValidationContext } from "./scoring.ts";

const HOUR = 3_600_000;
const MAX_WINNERS_PER_RUN = 30;

export async function loadRules(db: Db, season: number): Promise<Rules & { locked: boolean }> {
  const row = must(await db.from("rule_configs").select("*").eq("season", season).maybeSingle()) as (Rules & { locked: boolean }) | null;
  return row ? { ...DEFAULT_RULES, ...row } : { ...DEFAULT_RULES, locked: false };
}

export async function loadContext(db: Db, season: number): Promise<ValidationContext> {
  const [drivers, teams, races, rules] = await Promise.all([
    db.from("drivers").select("driver_number, team_name").eq("season", season),
    db.from("teams").select("name").eq("season", season).eq("active", true),
    db.from("races").select("session_key", { count: "exact", head: true }).eq("season", season).eq("kind", "Race").neq("status", "cancelada"),
    loadRules(db, season),
  ]);
  if (races.error) throw new Error(races.error.message);
  const d = must(drivers) as { driver_number: number; team_name: string | null }[];
  return {
    driverIds: d.map((x) => String(x.driver_number)),
    teamIds: (must(teams) as { name: string }[]).map((t) => t.name),
    driverTeam: Object.fromEntries(d.map((x) => [String(x.driver_number), x.team_name])),
    raceCount: races.count ?? 0,
    rules,
  };
}

export async function seasonOpen(db: Db, season: number): Promise<boolean> {
  return Boolean(must(await db.rpc("season_open", { s: season })));
}

export interface SyncReport {
  season: number;
  races: number;
  drivers: number;
  newResults: number;
  standings: boolean;
  note?: string;
}

export async function syncSeason(db: Db, season: number): Promise<SyncReport> {
  try {
    return await doSync(db, season);
  } catch (e) {
    await db.from("sync_state").upsert({ season, status: "error", last_error: (e as Error).message, last_error_at: new Date().toISOString() });
    throw e;
  }
}

async function doSync(db: Db, season: number): Promise<SyncReport> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  // 1) Calendario: una fila por Gran Premio
  const sessions = (await get<Session>("sessions", { year: season, session_name: "Race" })).filter((s) => s.session_type === "Race");
  if (!sessions.length) {
    await db.from("sync_state").upsert({ season, status: "ok", last_success_at: nowIso, last_error: null });
    return { season, races: 0, drivers: 0, newResults: 0, standings: false, note: "OpenF1 todavía no publicó el calendario de esta temporada." };
  }
  const sprints = await get<Session>("sessions", { year: season, session_name: "Sprint" });
  const meetings = await get<Meeting>("meetings", { year: season });
  const names = new Map(meetings.map((m) => [m.meeting_key, m.meeting_name]));
  const sprintMeetings = new Set(sprints.filter((s) => !s.is_cancelled).map((s) => s.meeting_key));
  const ended = (s: Session) => (s.date_end ? Date.parse(s.date_end) : Date.parse(s.date_start) + 2 * HOUR) <= now;
  let round = 0;
  const races = [...sessions]
    .sort((a, b) => a.date_start.localeCompare(b.date_start))
    .map((s) => {
      const cancelled = Boolean(s.is_cancelled);
      return {
        session_key: s.session_key,
        season,
        name: gpName(names.get(s.meeting_key), s.country_name),
        location: s.location,
        circuit: s.circuit_short_name ?? s.location,
        country: s.country_name,
        date_start: new Date(s.date_start).toISOString(),
        date_end: s.date_end ? new Date(s.date_end).toISOString() : null,
        kind: "Race",
        sprint: sprintMeetings.has(s.meeting_key),
        status: cancelled ? "cancelada" : ended(s) ? "disputada" : "programada",
        round: cancelled ? null : ++round,
      };
    });
  const manualRaces = must(await db.from("results").select("session_key").eq("manual", true)) as { session_key: number }[];
  const manualRace = new Set(manualRaces.map((r) => r.session_key));
  for (const race of races) {
    if (manualRace.has(race.session_key) && race.status === "programada") race.status = "disputada";
  }
  must(await db.from("races").upsert(races, { onConflict: "session_key" }));
  must(await db.from("races").delete().eq("season", season).not("session_key", "in", `(${races.map((r) => r.session_key).join(",")})`));

  const valid = races.filter((r) => r.status !== "cancelada");
  const disputed = valid.filter((r) => r.status === "disputada");
  const lastDisputed = disputed[disputed.length - 1];
  const started = valid.some((r) => Date.parse(r.date_start) <= now);

  // 2) Grilla: la de la última carrera disputada (o la primera programada). Si viene vacía no se toca la cargada a mano.
  const ref = lastDisputed ?? valid.find((r) => r.status === "programada");
  let grid = ref ? await get<Driver>("drivers", { session_key: ref.session_key }) : [];
  const existing = must(await db.from("drivers").select("driver_number").eq("season", season)) as unknown[];
  if (!grid.length && !existing.length) grid = await get<Driver>("drivers", { session_key: "latest" });
  if (grid.length) {
    const unique = [...new Map(grid.map((d) => [d.driver_number, d])).values()];
    const driverRows = unique.map((d) => ({
      season,
      driver_number: d.driver_number,
      acronym: d.name_acronym,
      full_name: d.full_name,
      team_name: d.team_name,
      team_colour: d.team_colour,
      country_code: countryCode(d.country_code, d.name_acronym),
    }));
    const teamRows = [...new Map(unique.filter((d) => d.team_name).map((d) => [d.team_name!, d.team_colour])).entries()].map(([name, colour]) => ({
      season,
      name,
      colour,
      active: true,
    }));
    // Antes de que empiece la temporada se reemplaza todo; después se suma, para no perder a quien ya corrió
    if (!started) {
      must(await db.from("drivers").delete().eq("season", season));
      must(await db.from("teams").delete().eq("season", season));
    }
    must(await db.from("drivers").upsert(driverRows, { onConflict: "season,driver_number" }));
    must(await db.from("teams").upsert(teamRows, { onConflict: "season,name" }));
  }

  // 3) Ganadores de las carreras disputadas que todavía no tenemos (secuencial)
  const keys = disputed.map((r) => r.session_key);
  const stored = keys.length
    ? (must(await db.from("results").select("session_key, classification, manual").in("session_key", keys)) as { session_key: number; classification: unknown; manual?: boolean }[])
    : [];
  const full = (r: { classification: unknown }) => Array.isArray(r.classification) && r.classification.length > 0;
  // Un resultado cargado a mano se vuelve a pedir: si la API ya lo publicó, lo reemplaza.
  const have = new Set(stored.filter((r) => full(r) && !r.manual).map((r) => r.session_key));
  const manualKept = new Set(stored.filter((r) => full(r) && r.manual).map((r) => r.session_key));
  let newResults = 0;
  for (const r of disputed.filter((x) => !have.has(x.session_key)).slice(0, MAX_WINNERS_PER_RUN)) {
    const rows = await get<ResultRow>("session_result", { session_key: r.session_key });
    const res = toResult(rows);
    if (!res) continue;
    const [winner] = await get<Driver>("drivers", { session_key: r.session_key, driver_number: res.p1 });
    must(await db.from("results").upsert({
      session_key: r.session_key,
      ...res,
      winner_team: winner?.team_name ?? null,
      classification: classificationOf(rows),
      manual: false,
    }, { onConflict: "session_key" }));
    have.add(r.session_key);
    manualKept.delete(r.session_key);
    newResults++;
  }
  const processed = disputed.filter((r) => have.has(r.session_key) || manualKept.has(r.session_key));
  const lastProcessed = processed[processed.length - 1];

  // 4) Campeonato real + victorias contadas en los resultados.
  // Si el admin cargó la última carrera a mano, el campeonato calculado no se pisa hasta que lo suelte.
  let standings = false;
  let keptManual = false;
  const manualRow = must(await db.from("sync_state").select("standings_manual").eq("season", season).maybeSingle()) as { standings_manual?: boolean } | null;
  if (manualRow?.standings_manual) keptManual = true;
  for (const r of keptManual ? [] : [...disputed].reverse().slice(0, 3)) {
    const ds = (await get<DriverStanding>("championship_drivers", { session_key: r.session_key })).filter((s) => typeof s.position_current === "number");
    if (!ds.length) continue;
    const ts = (await get<TeamStanding>("championship_teams", { session_key: r.session_key })).filter((s) => typeof s.position_current === "number");
    const winners = keys.length
      ? (must(await db.from("results").select("p1, winner_team").in("session_key", keys)) as { p1: number; winner_team: string | null }[])
      : [];
    const teamOf = new Map(
      (must(await db.from("drivers").select("driver_number, team_name").eq("season", season)) as { driver_number: number; team_name: string | null }[]).map(
        (d) => [d.driver_number, d.team_name],
      ),
    );
    const dWins = new Map<string, number>();
    const tWins = new Map<string, number>();
    for (const w of winners) {
      dWins.set(String(w.p1), (dWins.get(String(w.p1)) ?? 0) + 1);
      const team = w.winner_team ?? teamOf.get(w.p1);
      if (team) tWins.set(team, (tWins.get(team) ?? 0) + 1);
    }
    const roundNo = lastProcessed?.round ?? 0;
    const rows = [
      ...ds.map((s) => ({ season, kind: "driver", entry: String(s.driver_number), position: s.position_current, points: s.points_current ?? 0, wins: dWins.get(String(s.driver_number)) ?? 0, round: roundNo, updated_at: nowIso })),
      ...ts.map((s) => ({ season, kind: "team", entry: s.team_name, position: s.position_current, points: s.points_current ?? 0, wins: tWins.get(s.team_name) ?? 0, round: roundNo, updated_at: nowIso })),
    ];
    must(await db.from("standings").delete().eq("season", season));
    must(await db.from("standings").insert(rows));
    await applyCorrections(db, season);
    standings = true;
    break;
  }

  // 5) Estado de la temporada (solo avanza) y estado de la sincronización
  const seasonRow = must(await db.from("seasons").select("status, enrollment_close_date").eq("year", season).maybeSingle()) as
    { status: string; enrollment_close_date: string | null } | null;
  if (seasonRow) {
    let status = seasonRow.status;
    const firstStart = valid[0] ? Date.parse(valid[0].date_start) : Infinity;
    const close = Math.min(seasonRow.enrollment_close_date ? Date.parse(seasonRow.enrollment_close_date) : Infinity, firstStart);
    if (["pretemporada", "inscripciones"].includes(status) && now >= close) status = "cerrada";
    if (started && ["pretemporada", "inscripciones", "cerrada"].includes(status)) status = "en_curso";
    const hasStandings = standings || Boolean((must(await db.from("standings").select("entry").eq("season", season).limit(1)) as unknown[]).length);
    if (status === "en_curso" && valid.length && processed.length === valid.length && hasStandings) status = "finalizada";
    if (status !== seasonRow.status) must(await db.from("seasons").update({ status }).eq("year", season));
  }
  const next = valid.find((r) => r.status === "programada");
  const lastEnd = lastDisputed ? Date.parse(lastDisputed.date_end ?? lastDisputed.date_start) : 0;
  must(
    await db.from("sync_state").upsert({
      season,
      status: "ok",
      last_success_at: nowIso,
      last_error: null,
      last_processed_round: lastProcessed?.round ?? 0,
      last_processed_race: lastProcessed?.name ?? null,
      next_race: next?.name ?? null,
      next_race_date: next?.date_start ?? null,
      provisional: Boolean(lastDisputed) && now - lastEnd < 72 * HOUR,
    }),
  );

  await recomputeSeason(db, season);
  return {
    season,
    races: valid.length,
    drivers: grid.length,
    newResults,
    standings,
    ...(keptManual ? { note: "El campeonato calculado con la última carrera cargada a mano no se modificó." } : {}),
  };
}

/** Las correcciones excepcionales del admin se aplican encima del campeonato oficial */
export async function applyCorrections(db: Db, season: number) {
  const fixes = must(await db.from("standing_corrections").select("kind, entry, position, wins").eq("season", season)) as
    { kind: string; entry: string; position: number | null; wins: number | null }[];
  for (const f of fixes) {
    const patch: Record<string, number> = {};
    if (f.position != null) patch.position = f.position;
    if (f.wins != null) patch.wins = f.wins;
    if (Object.keys(patch).length) must(await db.from("standings").update(patch).eq("season", season).eq("kind", f.kind).eq("entry", f.entry));
  }
}

export async function recomputeSeason(db: Db, season: number): Promise<{ participants: number }> {
  const rules = await loadRules(db, season);
  const [enrollRes, standRes, syncRes] = await Promise.all([
    db.from("enrollments").select("user_id").eq("season", season).eq("status", "confirmada"),
    db.from("standings").select("kind, entry, position, wins").eq("season", season),
    db.from("sync_state").select("last_processed_round, last_processed_race").eq("season", season).maybeSingle(),
  ]);
  const enrolled = (must(enrollRes) as { user_id: string }[]).map((e) => e.user_id);
  const st = must(standRes) as { kind: string; entry: string; position: number; wins: number }[];
  if (!st.length || !enrolled.length) {
    must(await db.from("prode_standings").delete().eq("season", season));
    return { participants: 0 };
  }
  const actual = (kind: string): Actual[] => st.filter((s) => s.kind === kind).map((s) => ({ ref: s.entry, position: s.position, wins: s.wins }));
  const drivers = actual("driver");
  const teams = actual("team");
  const sync = must(syncRes) as { last_processed_round: number | null; last_processed_race: string | null } | null;
  const round = sync?.last_processed_round ?? 0;

  const preds = new Map(
    (must(await db.from("season_predictions").select("user_id, drivers, teams").eq("season", season).in("user_id", enrolled)) as
      (Prediction & { user_id: string })[]).map((p) => [p.user_id, p]),
  );
  const entries = enrolled.map((user_id) => {
    const p = preds.get(user_id);
    const d = scoreCategory(p?.drivers, drivers, rules);
    const t = scoreCategory(p?.teams, teams, rules);
    return {
      user_id,
      driver_points: d.points,
      team_points: t.points,
      total_points: d.points + t.points,
      exact_positions: d.exactPositions + t.exactPositions,
      exact_wins: d.exactWins + t.exactWins,
      position_error: d.positionError + t.positionError,
      wins_error: d.winsError + t.winsError,
      x2_hits: d.x2Hits + t.x2Hits,
      races_counted: round,
    };
  });
  const ranked = rankEntries(entries);

  // Variación contra la última foto de una fecha anterior
  const prevRows = must(
    await db.from("standing_history").select("user_id, position, round").eq("season", season).lt("round", round).order("round", { ascending: false }),
  ) as { user_id: string; position: number }[];
  const prev = new Map<string, number>();
  for (const r of prevRows) if (!prev.has(r.user_id)) prev.set(r.user_id, r.position);

  const nowIso = new Date().toISOString();
  must(await db.from("prode_standings").delete().eq("season", season));
  must(
    await db.from("prode_standings").insert(
      ranked.map((r) => ({ season, ...r, movement: prev.has(r.user_id) ? prev.get(r.user_id)! - r.position : 0, updated_at: nowIso })),
    ),
  );
  if (round > 0) {
    must(
      await db.from("standing_history").upsert(
        ranked.map((r) => ({
          season,
          user_id: r.user_id,
          round,
          race_name: sync?.last_processed_race ?? null,
          position: r.position,
          total_points: r.total_points,
          driver_points: r.driver_points,
          team_points: r.team_points,
          snapshot_at: nowIso,
        })),
        { onConflict: "season,user_id,round" },
      ),
    );
  }
  return { participants: ranked.length };
}
