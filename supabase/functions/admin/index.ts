// Acciones del administrador. Todas exigen role = 'admin' y quedan en el registro de actividad.
import { audit, caller, HttpError, json, must, readBody, requireAdmin, seasonOf, serve, serviceClient, type Caller, type Db } from "../_shared/http.ts";
import { countryCode } from "../_shared/identity.ts";
import { applyCorrections, recomputeSeason } from "../_shared/season.ts";
import { DEFAULT_RULES } from "../_shared/scoring.ts";

const STATUSES = ["pretemporada", "inscripciones", "cerrada", "en_curso", "finalizada"];
const OPEN = ["pretemporada", "inscripciones"];
const CLOSED_DEADLINE = "El plazo de inscripción ya cerró. No se puede extender ni reabrir desde el panel.";

const str = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const int = (v: unknown, min: number, max: number, label: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${label}: tiene que ser un número entero entre ${min} y ${max}.`);
  return n;
};
const date = (v: unknown, label: string): string | null => {
  if (v == null || v === "") return null;
  const t = Date.parse(String(v));
  if (Number.isNaN(t)) throw new HttpError(400, `${label}: la fecha no es válida.`);
  return new Date(t).toISOString();
};
const colour = (v: unknown): string | null => {
  const c = str(v, 7).replace(/^#/, "").toUpperCase();
  return /^[0-9A-F]{6}$/.test(c) ? c : null;
};
const reasonOf = (v: unknown) => {
  const r = str(v, 500);
  if (r.length < 5) throw new HttpError(400, "El motivo tiene que tener al menos 5 caracteres.");
  return r;
};

async function saveSeason(db: Db, me: Caller, b: Record<string, unknown>) {
  const year = int(b.year, 2023, 2100, "Año");
  const name = str(b.name, 80) || `Temporada ${year}`;
  const status = str(b.status, 20);
  if (!STATUSES.includes(status)) throw new HttpError(400, "Estado de temporada inválido.");
  const isActive = Boolean(b.is_active);
  const openDate = date(b.enrollment_open_date, "Apertura de inscripciones");
  const closeDate = date(b.enrollment_close_date, "Cierre de inscripciones");
  const notes = str(b.notes, 1000) || null;

  const prev = must(await db.from("seasons").select("status, enrollment_close_date").eq("year", year).maybeSingle()) as
    { status: string; enrollment_close_date: string | null } | null;
  if (prev?.enrollment_close_date && Date.now() >= Date.parse(prev.enrollment_close_date)) {
    const sameClose = closeDate !== null && Date.parse(closeDate) === Date.parse(prev.enrollment_close_date);
    if (!sameClose || (OPEN.includes(status) && !OPEN.includes(prev.status))) throw new HttpError(409, CLOSED_DEADLINE);
  }
  if (isActive) must(await db.from("seasons").update({ is_active: false }).neq("year", year));
  must(
    await db.from("seasons").upsert({
      year, name, status, is_active: isActive, enrollment_open_date: openDate, enrollment_close_date: closeDate, notes,
    }),
  );
  must(await db.from("rule_configs").upsert({ season: year, ...DEFAULT_RULES }, { onConflict: "season", ignoreDuplicates: true }));
  must(await db.from("sync_state").upsert({ season: year }, { onConflict: "season", ignoreDuplicates: true }));
  await audit(db, year, me, prev ? "temporada_actualizada" : "temporada_creada", `${name}: estado ${status}${isActive ? ", activa" : ""}${closeDate ? `, cierre ${closeDate}` : ""}.`);
  return { ok: true };
}

async function saveRules(db: Db, me: Caller, b: Record<string, unknown>) {
  const season = seasonOf(b);
  const current = must(await db.from("rule_configs").select("locked").eq("season", season).maybeSingle()) as { locked: boolean } | null;
  const seasonRow = must(await db.from("seasons").select("scoring_locked").eq("year", season).maybeSingle()) as { scoring_locked: boolean } | null;
  if (!seasonRow) throw new HttpError(404, "La temporada no existe.");
  if (current?.locked || seasonRow.scoring_locked) throw new HttpError(409, "El reglamento está bloqueado y ya no se puede editar.");
  const rules = {
    season,
    position_exact: int(b.position_exact, 0, 50, "Posición exacta"),
    position_near: int(b.position_near, 0, 50, "Posición a uno"),
    wins_exact: int(b.wins_exact, 0, 50, "Victorias exactas"),
    wins_near: int(b.wins_near, 0, 50, "Victorias a una"),
    x2_required: Boolean(b.x2_required),
    enforce_team_wins: Boolean(b.enforce_team_wins),
    tiebreakers: str(b.tiebreakers, 400) || null,
    locked: Boolean(b.locked),
  };
  must(await db.from("rule_configs").upsert(rules, { onConflict: "season" }));
  if (rules.locked) must(await db.from("seasons").update({ scoring_locked: true }).eq("year", season));
  await recomputeSeason(db, season);
  await audit(
    db, season, me, "reglamento_actualizado",
    `Exacta ${rules.position_exact}, a uno ${rules.position_near}, victorias ${rules.wins_exact}/${rules.wins_near}, X2 ${rules.x2_required ? "obligatorio" : "opcional"}${rules.locked ? ", bloqueado" : ""}.`,
  );
  return { ok: true };
}

async function reviewParticipant(db: Db, me: Caller, b: Record<string, unknown>) {
  const season = seasonOf(b);
  const userId = str(b.user_id, 64);
  const approve = b.decision === "aprobar";
  if (!approve && b.decision !== "rechazar") throw new HttpError(400, "Decisión inválida.");
  const note = approve ? null : reasonOf(b.reason);
  const current = must(await db.from("enrollments").select("status").eq("season", season).eq("user_id", userId).maybeSingle()) as { status: string } | null;
  if (!current) throw new HttpError(404, "Esa solicitud no existe.");
  if (approve && current.status !== "pendiente" && current.status !== "rechazada") throw new HttpError(409, "Esa participación ya estaba confirmada.");
  if (!approve && current.status !== "pendiente") throw new HttpError(409, "Solo se pueden rechazar predicciones enviadas. Para sacar a alguien confirmado, usá «Remover».");
  const reviewedAt = new Date().toISOString();
  must(
    await db.from("enrollments")
      .update({
        status: approve ? "confirmada" : "rechazada",
        reviewed_at: reviewedAt,
        reviewed_by: me.id,
        review_note: note,
        ...(approve ? { confirmed_at: reviewedAt } : {}),
      })
      .eq("season", season).eq("user_id", userId),
  );
  const profile = must(await db.from("profiles").select("display_name").eq("id", userId).maybeSingle()) as { display_name: string } | null;
  const who = profile?.display_name ?? userId;
  await audit(db, season, me, approve ? "inscripcion_aceptada" : "inscripcion_rechazada", approve ? `${who}: participación confirmada.` : `${who} fue rechazado: ${note}`);
  return { ok: true };
}
async function removeParticipant(db: Db, me: Caller, b: Record<string, unknown>) {
  const season = seasonOf(b);
  const userId = str(b.user_id, 64);
  const reason = reasonOf(b.reason);
  const profile = must(await db.from("profiles").select("display_name").eq("id", userId).maybeSingle()) as { display_name: string } | null;
  must(await db.from("season_predictions").delete().eq("season", season).eq("user_id", userId));
  must(await db.from("standing_history").delete().eq("season", season).eq("user_id", userId));
  must(await db.from("enrollments").delete().eq("season", season).eq("user_id", userId));
  await recomputeSeason(db, season);
  await audit(db, season, me, "participante_removido", `${profile?.display_name ?? userId}: ${reason}`);
  return { ok: true };
}

async function manageGrid(db: Db, me: Caller, b: Record<string, unknown>) {
  const season = seasonOf(b);
  let detail: string;
  switch (b.op) {
    case "add-team": {
      const name = str(b.name, 60);
      if (!name) throw new HttpError(400, "Poné el nombre del constructor.");
      must(await db.from("teams").upsert({ season, name, colour: colour(b.colour), active: true }, { onConflict: "season,name" }));
      detail = `Constructor ${name} cargado.`;
      break;
    }
    case "delete-team": {
      const name = str(b.name, 60);
      const used = must(await db.from("drivers").select("driver_number").eq("season", season).eq("team_name", name)) as unknown[];
      if (used.length) throw new HttpError(409, "Primero sacá a los pilotos de ese constructor.");
      must(await db.from("teams").delete().eq("season", season).eq("name", name));
      detail = `Constructor ${name} eliminado.`;
      break;
    }
    case "add-driver": {
      const first = str(b.first_name, 40);
      const last = str(b.last_name, 40);
      const acronym = str(b.acronym, 3).toUpperCase();
      const number = int(b.number, 0, 99, "Número");
      const team = str(b.team, 60);
      if (!first || !last) throw new HttpError(400, "Poné nombre y apellido.");
      if (!/^[A-Z]{3}$/.test(acronym)) throw new HttpError(400, "La sigla tiene que tener 3 letras.");
      const t = must(await db.from("teams").select("colour").eq("season", season).eq("name", team).maybeSingle()) as { colour: string | null } | null;
      if (!t) throw new HttpError(400, "Elegí un constructor de la grilla.");
      must(
        await db.from("drivers").upsert(
          { season, driver_number: number, acronym, full_name: `${first} ${last.toUpperCase()}`, team_name: team, team_colour: colour(b.colour) ?? t.colour, country_code: countryCode(null, acronym) },
          { onConflict: "season,driver_number" },
        ),
      );
      detail = `Piloto #${number} ${acronym} (${team}) cargado.`;
      break;
    }
    case "delete-driver": {
      const number = int(b.number, 0, 99, "Número");
      must(await db.from("drivers").delete().eq("season", season).eq("driver_number", number));
      detail = `Piloto #${number} eliminado.`;
      break;
    }
    default:
      throw new HttpError(400, "Operación de grilla desconocida.");
  }
  await audit(db, season, me, "grilla_actualizada", detail);
  return { ok: true };
}

async function correctStanding(db: Db, me: Caller, b: Record<string, unknown>) {
  const season = seasonOf(b);
  const kind = b.kind === "team" ? "team" : b.kind === "driver" ? "driver" : null;
  if (!kind) throw new HttpError(400, "Categoría inválida.");
  const entry = str(b.entry, 60);
  if (!entry) throw new HttpError(400, "Elegí el piloto o constructor.");
  const position = int(b.position, 1, 40, "Posición");
  const wins = int(b.wins, 0, 40, "Victorias");
  const reason = reasonOf(b.reason);
  must(
    await db.from("standing_corrections").upsert({ season, kind, entry, position, wins, reason, created_by: me.id, created_at: new Date().toISOString() }, {
      onConflict: "season,kind,entry",
    }),
  );
  const exists = must(await db.from("standings").select("entry").eq("season", season).eq("kind", kind).eq("entry", entry).maybeSingle());
  if (!exists) must(await db.from("standings").insert({ season, kind, entry, position, wins, points: 0 }));
  await applyCorrections(db, season);
  await recomputeSeason(db, season);
  await audit(db, season, me, "correccion_resultado", `${kind === "driver" ? "Piloto" : "Constructor"} ${entry}: P${position}, ${wins} victorias. Motivo: ${reason}`);
  return { ok: true };
}

// Puntos de un Gran Premio (P1 a P10). Sin punto de vuelta rápida.
const RACE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

interface FinishIn {
  driver_number: number;
  position: number | null;
  dnf: boolean;
  dns: boolean;
  dsq: boolean;
}
interface StandingRow {
  kind: "driver" | "team";
  entry: string;
  position: number;
  points: number;
  wins: number;
}

function racePoints(position: number | null, out: boolean): number {
  if (out || position == null || position < 1 || position > RACE_POINTS.length) return 0;
  return RACE_POINTS[position - 1];
}

function parseFinishes(raw: unknown, allowed: Set<number>): FinishIn[] {
  if (!Array.isArray(raw) || !raw.length) throw new HttpError(400, "Falta el orden de llegada.");
  const seen = new Set<number>();
  const out: FinishIn[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") throw new HttpError(400, "Hay una fila inválida en el resultado.");
    const row = item as Record<string, unknown>;
    const driver = int(row.driver_number, 0, 99, "Piloto");
    if (!allowed.has(driver)) throw new HttpError(400, `El piloto #${driver} no está en la grilla.`);
    if (seen.has(driver)) throw new HttpError(400, `Repetiste al piloto #${driver}.`);
    seen.add(driver);
    const dnf = Boolean(row.dnf);
    const dns = Boolean(row.dns);
    const dsq = Boolean(row.dsq);
    const flags = Number(dnf) + Number(dns) + Number(dsq);
    if (flags > 1) throw new HttpError(400, `El piloto #${driver} no puede tener más de un estado.`);
    const retired = flags === 1;
    const position = retired || row.position == null || row.position === "" ? null : int(row.position, 1, 40, `Posición de #${driver}`);
    if (!retired && position == null) throw new HttpError(400, `Al piloto #${driver} le falta la posición.`);
    out.push({ driver_number: driver, position, dnf, dns, dsq });
  }
  if (seen.size !== allowed.size) throw new HttpError(400, "Completá a todos los pilotos de la grilla: posición o DNF, DNS o DSQ.");
  const classified = out.filter((f) => f.position != null).sort((a, b) => (a.position as number) - (b.position as number));
  if (classified.length < 3) throw new HttpError(400, "Tiene que haber al menos tres pilotos clasificados.");
  classified.forEach((f, i) => {
    if (f.position !== i + 1) throw new HttpError(400, "Las posiciones de los que llegaron tienen que ser 1, 2, 3… sin huecos ni repetidos.");
  });
  return out;
}

function applyRace(
  rows: StandingRow[],
  finishes: FinishIn[],
  teamOf: Map<number, string | null>,
  sign: 1 | -1,
) {
  const byKey = new Map(rows.map((r) => [`${r.kind}:${r.entry}`, r]));
  const touch = (kind: "driver" | "team", entry: string, points: number, wins: number) => {
    const key = `${kind}:${entry}`;
    const cur = byKey.get(key) ?? { kind, entry, position: 999, points: 0, wins: 0 };
    cur.points = Math.max(0, Number(cur.points) + sign * points);
    cur.wins = Math.max(0, Number(cur.wins) + sign * wins);
    byKey.set(key, cur);
  };
  for (const f of finishes) {
    const retired = f.dnf || f.dns || f.dsq;
    const pts = racePoints(f.position, retired);
    const win = !retired && f.position === 1 ? 1 : 0;
    touch("driver", String(f.driver_number), pts, win);
    const team = teamOf.get(f.driver_number);
    if (team) touch("team", team, pts, win);
  }
  const next = [...byKey.values()];
  for (const kind of ["driver", "team"] as const) {
    const group = next.filter((r) => r.kind === kind).sort((a, b) => b.points - a.points || b.wins - a.wins || a.position - b.position || a.entry.localeCompare(b.entry));
    group.forEach((r, i) => {
      r.position = i + 1;
    });
  }
  return next;
}

/** Carga solo el orden de la última carrera y lo suma al campeonato que ya está guardado. */
async function saveLastRace(db: Db, me: Caller, b: Record<string, unknown>) {
  const season = seasonOf(b);
  const grid = must(await db.from("drivers").select("driver_number, team_name").eq("season", season)) as { driver_number: number; team_name: string | null }[];
  if (!grid.length) throw new HttpError(409, "Primero tiene que haber pilotos en la grilla.");
  const races = must(
    await db.from("races").select("session_key, name, round").eq("season", season).neq("status", "cancelada").order("round", { ascending: false }),
  ) as { session_key: number; name: string; round: number | null }[];
  const last = races.find((r) => r.round != null);
  if (!last) throw new HttpError(409, "Esta temporada no tiene una última carrera.");
  if (Number(b.session_key) !== last.session_key) throw new HttpError(400, "Solo se puede cargar el resultado de la última carrera.");
  const finishes = parseFinishes(b.finishes, new Set(grid.map((d) => d.driver_number)));
  const prev = must(await db.from("results").select("classification, manual").eq("session_key", last.session_key).maybeSingle()) as { classification: unknown; manual?: boolean } | null;
  if (prev && !prev.manual) throw new HttpError(409, "Esta carrera ya tiene el resultado de OpenF1.");
  const standings = must(await db.from("standings").select("kind, entry, position, points, wins, round").eq("season", season)) as (StandingRow & { round: number })[];
  const sync = must(await db.from("sync_state").select("last_processed_round, standings_manual, status").eq("season", season).maybeSingle()) as { last_processed_round: number; standings_manual?: boolean; status: string } | null;
  const alreadyIncluded = standings.some((s) => s.round >= (last.round ?? 0)) && !(prev?.manual && sync?.standings_manual);
  if (standings.length && alreadyIncluded) throw new HttpError(409, "El campeonato ya incluye esta carrera.");
  if (!standings.length && (last.round ?? 0) > 1) throw new HttpError(409, "Primero tiene que estar el campeonato de las carreras anteriores. Sincronizá y, si OpenF1 ya publicó todo menos esta fecha, volvé a cargarla.");
  const teamOf = new Map(grid.map((d) => [d.driver_number, d.team_name]));
  let rows: StandingRow[] = standings.map((s) => ({ kind: s.kind, entry: s.entry, position: s.position, points: Number(s.points), wins: s.wins }));
  if (prev?.manual && Array.isArray(prev.classification)) rows = applyRace(rows, prev.classification as FinishIn[], teamOf, -1);
  rows = applyRace(rows, finishes, teamOf, 1);
  const ordered = [...finishes].sort((a, b) => {
    if (a.position == null && b.position == null) return a.driver_number - b.driver_number;
    if (a.position == null) return 1;
    if (b.position == null) return -1;
    return a.position - b.position;
  });
  const classified = ordered.filter((f) => f.position != null);
  const winner = classified[0];
  const nowIso = new Date().toISOString();
  must(await db.from("results").upsert({
    session_key: last.session_key,
    p1: winner.driver_number,
    p2: classified[1].driver_number,
    p3: classified[2].driver_number,
    dnfs: finishes.filter((f) => f.dnf).length,
    winner_team: teamOf.get(winner.driver_number) ?? null,
    classification: ordered,
    manual: true,
    fetched_at: nowIso,
  }, { onConflict: "session_key" }));
  must(await db.from("races").update({ status: "disputada" }).eq("session_key", last.session_key));
  must(await db.from("standings").delete().eq("season", season));
  if (rows.length) {
    must(await db.from("standings").insert(rows.map((r) => ({ season, ...r, round: last.round ?? 0, updated_at: nowIso }))));
  }
  await applyCorrections(db, season);
  const patch = { standings_manual: true, last_processed_round: last.round ?? 0, last_processed_race: last.name };
  if (sync) must(await db.from("sync_state").update(patch).eq("season", season));
  else must(await db.from("sync_state").insert({ season, status: "ok", ...patch }));
  await recomputeSeason(db, season);
  await audit(db, season, me, "carrera_manual", `Resultado cargado a mano: ${last.name}. El campeonato suma esta carrera y la sincronización no lo pisa.`);
  return { ok: true, manual: true, race: last.name };
}

async function releaseStandings(db: Db, me: Caller, b: Record<string, unknown>) {
  const season = seasonOf(b);
  const sync = must(await db.from("sync_state").select("season").eq("season", season).maybeSingle());
  if (!sync) throw new HttpError(404, "Esta temporada todavía no tiene sincronización.");
  must(await db.from("sync_state").update({ standings_manual: false }).eq("season", season));
  await audit(db, season, me, "carrera_manual", "Se soltó la última carrera cargada a mano. La próxima sincronización vuelve a tomar el campeonato de OpenF1.");
  return { ok: true, manual: false };
}

serve(async (req) => {
  const db = serviceClient();
  const me = await caller(req, db);
  requireAdmin(me);
  const b = await readBody(req);
  switch (b.action) {
    case "save-season": return json(await saveSeason(db, me, b));
    case "save-rules": return json(await saveRules(db, me, b));
    case "review-participant": return json(await reviewParticipant(db, me, b));
    case "remove-participant": return json(await removeParticipant(db, me, b));
    case "manage-grid": return json(await manageGrid(db, me, b));
    case "correct-standing": return json(await correctStanding(db, me, b));
    case "save-last-race": return json(await saveLastRace(db, me, b));
    case "release-standings": return json(await releaseStandings(db, me, b));
    default: throw new HttpError(400, "Acción desconocida.");
  }
});
