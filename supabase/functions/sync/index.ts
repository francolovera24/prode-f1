// Sincronización con OpenF1 y recálculo de la tabla. La dispara un admin desde el panel o el cron.
import { audit, caller, HttpError, json, must, readBody, requireAdmin, seasonOf, serve, serviceClient } from "../_shared/http.ts";
import { recomputeSeason, syncSeason } from "../_shared/season.ts";

serve(async (req) => {
  const db = serviceClient();
  const cronSecret = Deno.env.get("CRON_SECRET");
  const fromCron = Boolean(cronSecret) && req.headers.get("x-cron-secret") === cronSecret;

  if (fromCron) {
    const active = must(await db.from("seasons").select("year").eq("is_active", true).maybeSingle()) as { year: number } | null;
    if (!active) return json({ ok: true, note: "No hay temporada activa." });
    return json(await syncSeason(db, active.year));
  }

  const me = await caller(req, db);
  requireAdmin(me);
  const body = await readBody(req);
  const season = seasonOf(body);
  switch (body.action) {
    case "sync-season": {
      const report = await syncSeason(db, season);
      await audit(db, season, me, "sincronizacion_manual", `${report.races} carreras, ${report.newResults} resultados nuevos${report.standings ? ", campeonato actualizado" : ""}.${report.note ? ` ${report.note}` : ""}`);
      return json(report);
    }
    case "recompute-season": {
      const r = await recomputeSeason(db, season);
      await audit(db, season, me, "recalculo_clasificacion", `Tabla recalculada con ${r.participants} participantes confirmados.`);
      return json(r);
    }
    default:
      throw new HttpError(400, "Acción desconocida.");
  }
});
