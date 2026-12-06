import { lineChart } from "../lib/chart";
import { closeAt, confirmedIds, getSeason, loadSeason, personColour, seasonBadge, validRaces, type SeasonData } from "../lib/data";
import { icon } from "../lib/icons";
import { boot } from "../lib/layout";
import { $, avatar, chip, countdown, empty, esc, fmtDateTime } from "../lib/ui";
import { historySeries, syncPanel } from "../lib/widgets";

const PODIUM = ["var(--gold)", "var(--silver)", "var(--bronze)"];

function nextRace(d: SeasonData): string {
  const r = validRaces(d.races).find((x) => x.status === "programada");
  if (!r) return empty("calendar", "Sin próximo Gran Premio", d.races.length ? "La temporada ya no tiene carreras por disputar." : "OpenF1 todavía no publicó el calendario de esta temporada.");
  return `<div class="next-gp"><span class="eyebrow">Ronda ${r.round ?? "—"}</span><h3>${esc(r.name)}</h3>${r.sprint ? chip("Sprint", "chip-gold") : ""}
    <dl class="kv"><dt>Circuito</dt><dd>${esc(r.circuit ?? r.location)}</dd><dt>País</dt><dd>${esc(r.country ?? "—")}</dd><dt>Largada</dt><dd>${fmtDateTime(r.date_start)} (hora ARG)</dd></dl></div>`;
}

function podium(d: SeasonData): string {
  const top = d.prode.slice(0, 3);
  if (!top.length) return empty("trophy", "Sin podio todavía", "La tabla arranca cuando se procese el primer Gran Premio.");
  return `<div class="podium-list">${top
    .map((r, i) => {
      const p = d.profiles.get(r.user_id);
      return `<a class="podium-row" style="--c:${PODIUM[i]}" href="participante.html?user=${r.user_id}"><span class="p">${r.position}</span>${avatar(p, 36)}<span class="name">${esc(p?.display_name ?? "Participante")}</span><span class="pts">${r.total_points}</span></a>`;
    })
    .join("")}</div>`;
}

function people(d: SeasonData): string {
  const ids = confirmedIds(d);
  if (!ids.length) return empty("users", "La grilla se está armando", "Cuando un administrador confirme una participación, la ficha aparece en esta galería.");
  const pos = new Map(d.prode.map((r) => [r.user_id, r]));
  const sorted = [...ids].sort((a, b) => (pos.get(a)?.position ?? 999) - (pos.get(b)?.position ?? 999));
  return `<div class="people mini">${sorted
    .slice(0, 8)
    .map((id, i) => {
      const p = d.profiles.get(id);
      const r = pos.get(id);
      return `<a class="person mini" style="--c:${personColour(p, i)}" href="participante.html?user=${id}"><div class="bar"></div><div class="body">${avatar(p, 40, { square: true })}<div><h3>${esc(p?.display_name ?? "Participante")}</h3><span class="team">${r ? `P${r.position} · ${r.total_points} pts` : "Sin puntos todavía"}</span></div></div></a>`;
    })
    .join("")}</div>`;
}

boot("index", async ({ me, main }) => {
  const season = await getSeason();
  const wrap = main.parentElement!;
  if (!season) {
    main.innerHTML = empty("calendar", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, tus predicciones van a aparecer acá.");
    return;
  }
  const d = await loadSeason(season);
  const badge = seasonBadge(d);
  const enrolled = d.enrollments.length;
  const confirmed = confirmedIds(d).length;
  const played = d.races.filter((r) => r.status === "disputada").length;
  const chart = historySeries(d, 6);

  wrap.innerHTML = `
  <section class="hero carbon-grid">
    <div class="speed speed-lines"></div>
    <div class="container inner">
      <div>
        ${chip(badge.label, badge.kind, true)}
        <span class="eyebrow" style="display:block;margin-top:18px">${esc(season.name)}</span>
        <h1>F1 PRODE<span class="year gold-text">${season.year}</span></h1>
        <p class="lead">Predecí la clasificación final de pilotos y constructores, apostá tus X2 y seguí la temporada de Fórmula 1 carrera por fecha contra tus amigos.</p>
        <div class="ctas">
          <a class="btn btn-primary" href="clasificacion.html">Ver clasificación</a>
          ${me ? `<a class="btn" href="mis-predicciones.html">Mis predicciones</a>` : `<a class="btn" href="register.html">Sumarme al prode</a>`}
        </div>
      </div>
      <div class="panel">
        <span class="eyebrow">Cierre de inscripciones · Hora ARG</span>
        <div id="cd"></div>
        <p class="muted" style="font-size:13px">${closeAt(d) ? fmtDateTime(closeAt(d)) : ""}</p>
      </div>
    </div>
  </section>
  <div class="container">
    <div class="metrics">
      <div class="metric"><span class="eyebrow">Inscriptos</span><b>${enrolled}</b></div>
      <div class="metric"><span class="eyebrow">Confirmados</span><b>${confirmed}</b></div>
      <div class="metric"><span class="eyebrow">Pendientes</span><b>${enrolled - confirmed}</b></div>
      <div class="metric"><span class="eyebrow">Carreras disputadas</span><b>${played}</b></div>
    </div>
    <section class="block grid-2">
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Calendario</span><h2>Próximo Gran Premio</h2></div></div>${nextRace(d)}</div>
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Prode</span><h2>Podio actual</h2></div><a class="more" href="clasificacion.html">Tabla completa →</a></div>${podium(d)}</div>
    </section>
    <section class="block panel">
      <div class="panel-head"><div><span class="eyebrow">Fecha a fecha</span><h2>Evolución del prode</h2></div><a class="more" href="evolucion.html">Ver evolución →</a></div>
      ${chart.labels.length ? lineChart({ ...chart, mode: "position" }) : empty("chart", "Todavía no hay fechas procesadas", "El gráfico se construye con los resultados reales almacenados después de cada Gran Premio.")}
    </section>
    <section class="block panel">
      <div class="panel-head"><div><span class="eyebrow">${confirmed} confirmados</span><h2>Participantes</h2></div><a class="more" href="protagonistas.html">Ver galería →</a></div>
      ${people(d)}
    </section>
    <section class="block grid-2">
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Datos oficiales</span><h2>Sincronización</h2></div></div>${syncPanel(d.sync)}</div>
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Atajos</span><h2>Accesos rápidos</h2></div></div>
        <div class="quick">
          <a href="mis-predicciones.html">Mis predicciones ${icon.flag}</a>
          <a href="mi-perfil.html">Mi perfil ${icon.user}</a>
          <a href="resultados.html">Resultados reales ${icon.table}</a>
          <a class="gala" href="gala.html">Modo gala ${icon.trophy}</a>
        </div>
      </div>
    </section>
  </div>`;
  countdown($("#cd")!, closeAt(d));
});
