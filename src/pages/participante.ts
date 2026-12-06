import { rankingRows, type Ranking } from "../../supabase/functions/_shared/scoring.ts";
import { driverLabel, getSeason, isOpen, loadPredictions, loadSeason, personColour, teamColour, type SeasonData } from "../lib/data";
import { crestMark, flagMark } from "../lib/identity";
import { icon } from "../lib/icons";
import { boot } from "../lib/layout";
import { avatar, chip, empty, esc } from "../lib/ui";

function predictionColumn(d: SeasonData, title: string, r: Ranking, kind: "driver" | "team"): string {
  const real = new Map(d.standings.filter((s) => s.kind === kind).map((s) => [s.entry, s]));
  return `<div><h3 style="font-size:20px;margin-bottom:10px">${title}</h3><div class="table-wrap"><table class="data"><thead><tr><th>Pos</th><th>${
    kind === "driver" ? "Piloto" : "Constructor"
  }</th><th class="r">Vict. pred.</th><th class="r">Vict. real</th><th class="r">Puesto</th></tr></thead><tbody>${rankingRows(r)
    .map((row) => {
      const label = kind === "driver" ? driverLabel(d.drivers, row.ref) : { name: row.ref, colour: teamColour(d.teams, row.ref) };
      const drv = d.drivers.find((x) => String(x.driver_number) === row.ref);
      const mark = kind === "driver" ? flagMark(drv?.country_code, drv?.acronym) : crestMark(row.ref);
      const actual = real.get(row.ref);
      const hit = actual != null && actual.wins > 0 && actual.wins === row.wins;
      return `<tr><td class="pos">${row.position}</td><td><span class="who">${mark}<span class="team-bar" style="background:${label.colour}"></span><b>${esc(label.name)}</b>${
        row.x2 ? ' <span class="x2-tag">X2</span>' : ""
      }</span></td><td class="r win-pred">${row.wins}</td><td class="r win-real${hit ? " hit" : ""}">${actual ? actual.wins : "—"}</td><td class="r">${actual ? `P${actual.position}` : "—"}</td></tr>`;
    })
    .join("")}</tbody></table></div></div>`;
}

boot("participante", async ({ me, main }) => {
  const userId = new URLSearchParams(location.search).get("user") ?? "";
  const season = await getSeason();
  if (!season) {
    main.innerHTML = empty("calendar", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, tus predicciones van a aparecer acá.");
    return;
  }
  const d = await loadSeason(season);
  const p = d.profiles.get(userId);
  if (!p) {
    main.innerHTML = empty("user", "Participante no encontrado", "El enlace no corresponde a ningún participante del prode.");
    return;
  }
  const idx = d.prode.findIndex((r) => r.user_id === userId);
  const row = d.prode[idx];
  const colour = personColour(p, Math.max(idx, 0));
  const hist = d.history.filter((h) => h.user_id === userId).sort((a, b) => b.round - a.round);
  const best = hist.length ? Math.min(...hist.map((h) => h.position)) : null;
  const leader = hist.filter((h) => h.position === 1).length;
  const open = isOpen(d);
  const enrolled = d.enrollments.some((e) => e.user_id === userId);

  let predictions = "";
  if (open && me?.role !== "admin") {
    predictions = `<div class="lock-card">${icon.lock}<p>Las predicciones se publican cuando cierran las inscripciones.</p></div>`;
  } else {
    const [pred] = await loadPredictions(season.year, userId);
    predictions = pred
      ? `<div class="summary-cols">${predictionColumn(d, "Pilotos", pred.drivers, "driver")}${predictionColumn(d, "Constructores", pred.teams, "team")}</div>`
      : empty("flag", "Sin predicciones", enrolled ? "Este participante no cargó predicciones para la temporada." : "Este participante no se inscribió en esta temporada.");
  }

  main.innerHTML = `
    <section class="profile-hero" style="--c:${colour}">
      <div class="band speed-lines" style="background-color:${colour}22"></div>
      <div class="content">
        ${avatar(p, 112, { ring: colour })}
        <div style="flex:1;min-width:200px">
          ${p.race_number != null ? `<span class="gold-text" style="font:italic 800 26px/1 var(--font-display)">#${p.race_number}</span>` : ""}
          <h1>${esc(p.display_name)}</h1>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">${row ? chip(`P${row.position} · ${row.total_points} pts`, "chip-gold") : chip("Sin puntos todavía")}</div>
        </div>
      </div>
      <div style="padding:0 20px 22px">
        <p class="muted">${esc(p.favorite_team ?? "Sin escudería favorita")} · ${esc(p.favorite_driver ?? "Sin piloto favorito")}</p>
        ${p.tagline ? `<p class="quote">“${esc(p.tagline)}”</p>` : ""}
        ${p.bio ? `<p style="margin-top:12px;white-space:pre-line">${esc(p.bio)}</p>` : ""}
      </div>
    </section>
    <div class="stats">
      <div class="metric"><span class="eyebrow">Puntos pilotos</span><b>${row?.driver_points ?? 0}</b></div>
      <div class="metric"><span class="eyebrow">Puntos constructores</span><b>${row?.team_points ?? 0}</b></div>
      <div class="metric"><span class="eyebrow">Mejor posición</span><b>${best ? `P${best}` : "—"}</b></div>
      <div class="metric"><span class="eyebrow">Fechas como líder</span><b>${leader}</b></div>
    </div>
    <section class="block panel">
      <div class="panel-head"><div><span class="eyebrow">Temporada completa</span><h2>Predicciones</h2></div></div>
      ${predictions}
    </section>
    <section class="block panel">
      <div class="panel-head"><div><span class="eyebrow">${esc(season.name)}</span><h2>Historial de fechas</h2></div></div>
      ${
        hist.length
          ? `<div class="list">${hist
              .map((h) => `<div class="list-row"><div class="grow"><b>R${h.round} · ${esc(h.race_name ?? "Gran Premio")}</b></div><span class="chip">P${h.position}</span><b>${h.total_points} pts</b></div>`)
              .join("")}</div>`
          : empty("chart", "Todavía no hay fechas procesadas", "El gráfico se construye con los resultados reales almacenados después de cada Gran Premio.")
      }
    </section>`;
});
