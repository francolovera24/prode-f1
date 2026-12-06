// Acciones del participante: armar la predicción y, cuando está completa, enviarla para que un admin confirme la participación.
import { audit, caller, HttpError, json, must, readBody, seasonOf, serve, serviceClient, type Caller, type Db } from "../_shared/http.ts";
import { loadContext, seasonOpen } from "../_shared/season.ts";
import { sanitizePrediction, validatePrediction } from "../_shared/scoring.ts";

interface Enrollment { status: "pendiente" | "borrador" | "confirmada" | "rechazada" }

async function enrollmentOf(db: Db, season: number, userId: string): Promise<Enrollment | null> {
  return must(await db.from("enrollments").select("status").eq("season", season).eq("user_id", userId).maybeSingle()) as Enrollment | null;
}

async function requireOpen(db: Db, season: number) {
  if (!(await seasonOpen(db, season))) throw new HttpError(409, "Las inscripciones de esta temporada están cerradas.");
}

/** El primer guardado abre el borrador. Un envío simultáneo puede chocar con la clave: se ignora. */
async function ensureDraft(db: Db, season: number, userId: string) {
  const ins = await db.from("enrollments").insert({ season, user_id: userId, status: "borrador" });
  const err = ins.error as { message: string; code?: string } | null;
  if (err && err.code !== "23505" && !/duplicate key/i.test(err.message)) throw new Error(err.message);
}

async function savePredictions(db: Db, me: Caller, body: Record<string, unknown>) {
  const season = seasonOf(body);
  let enrollment = await enrollmentOf(db, season, me.id);
  if (enrollment?.status === "rechazada") throw new HttpError(403, "Tu participación fue rechazada. Hablá con el organizador.");
  if (enrollment?.status === "pendiente") throw new HttpError(403, "Tu predicción ya fue enviada y está esperando que un administrador confirme tu participación.");
  await requireOpen(db, season);
  const ctx = await loadContext(db, season);
  const pred = sanitizePrediction({ drivers: body.drivers, teams: body.teams }, ctx);
  if (typeof pred === "string") throw new HttpError(400, pred);
  if (enrollment?.status === "confirmada") {
    const errors = validatePrediction(pred, ctx);
    if (errors.length) {
      throw new HttpError(400, "Tu participación está confirmada: los cambios se guardan solo si la predicción sigue siendo válida.", errors);
    }
  }
  if (!enrollment) {
    await ensureDraft(db, season, me.id);
    enrollment = await enrollmentOf(db, season, me.id);
    if (!enrollment) throw new HttpError(500, "No se pudo abrir tu borrador.");
  }
  const savedAt = new Date().toISOString();
  must(await db.from("season_predictions").upsert({ user_id: me.id, season, drivers: pred.drivers, teams: pred.teams, updated_at: savedAt }, { onConflict: "user_id,season" }));
  must(await db.from("enrollments").update({ predictions_updated_at: savedAt }).eq("season", season).eq("user_id", me.id));
  return { ok: true, savedAt, status: enrollment.status };
}

async function confirmEntry(db: Db, me: Caller, body: Record<string, unknown>) {
  const season = seasonOf(body);
  const enrollment = await enrollmentOf(db, season, me.id);
  if (enrollment?.status === "pendiente") throw new HttpError(409, "Ya enviaste tu predicción. Está esperando que un administrador confirme tu participación.");
  if (enrollment?.status === "rechazada") throw new HttpError(403, "Tu participación fue rechazada. Hablá con el organizador.");
  if (enrollment?.status === "confirmada") throw new HttpError(409, "Tu participación ya está confirmada.");
  await requireOpen(db, season);
  const saved = must(await db.from("season_predictions").select("drivers, teams").eq("season", season).eq("user_id", me.id).maybeSingle());
  if (!saved) throw new HttpError(400, "Todavía no guardaste tus predicciones.");
  const errors = validatePrediction(saved, await loadContext(db, season));
  if (errors.length) throw new HttpError(400, "Tu predicción todavía tiene errores.", errors);
  const sentAt = new Date().toISOString();
  if (!enrollment) await ensureDraft(db, season, me.id);
  must(await db.from("enrollments").update({ status: "pendiente", predictions_updated_at: sentAt }).eq("season", season).eq("user_id", me.id));
  await audit(db, season, me, "solicitud_inscripcion", `${me.email} envió su predicción para confirmar la participación.`);
  return { ok: true, status: "pendiente", sentAt };
}

serve(async (req) => {
  const db = serviceClient();
  const me = await caller(req, db);
  const body = await readBody(req);
  switch (body.action) {
    case "save-predictions":
      return json(await savePredictions(db, me, body));
    case "confirm-entry":
      return json(await confirmEntry(db, me, body));
    default:
      throw new HttpError(400, "Acción desconocida.");
  }
});
