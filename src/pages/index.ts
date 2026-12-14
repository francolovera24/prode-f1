import { lineChart } from "../lib/chart";
import { closeAt, confirmedIds, getSeason, loadSeason, personColour, sealPublic, seasonBadge, validRaces, type SeasonData } from "../lib/data";
import { crownYear, identHtml } from "../lib/marks";
import { flagMark, placeFlag } from "../lib/identity";
import { boot } from "../lib/layout";
import { $, avatar, chip, countdown, empty, esc, fmtDate, fmtDateTime, sealedBanner } from "../lib/ui";
import { loadChampions, type HallChampion } from "../lib/hall";
import { historySeries } from "../lib/widgets";

const HALL_FALLBACK = [
  { year: 2026, champion: "Ferra" },
  { year: 2025, champion: "Piña" },
  { year: 2024, champion: "Juampi" },
  { year: 2023, champion: "Churri" },
];

const PODIUM = ["var(--gold)", "var(--silver)", "var(--bronze)"];

function nextRace(d: SeasonData): string {
  const r = validRaces(d.races).find((x) => x.status === "programada");
  if (!r) return empty("calendar", "Sin próximo Gran Premio", d.races.length ? "La temporada ya no tiene carreras por disputar." : "OpenF1 todavía no publicó el calendario de esta temporada.");
  return `<div class="next-gp"><span class="eyebrow">Ronda ${r.round ?? "—"}</span><h3>${esc(r.name)}</h3>${r.sprint ? chip("Sprint", "chip-gold") : ""}
    <dl class="kv"><dt>Circuito</dt><dd>${esc(r.circuit ?? r.location)}</dd><dt>País</dt><dd>${esc(r.country ?? "—")}</dd><dt>Largada</dt><dd>${fmtDateTime(r.date_start)} (hora ARG)</dd></dl></div>`;
}

function podium(d: SeasonData): string {
  const top = d.prode.slice(0, 3);
  if (!top.length) return `<p class="muted">${d.sealed ? "El podio está oculto." : "La tabla se arma con el primer Gran Premio."}</p>`;
  return `<div class="podium-list">${top
    .map((r, i) => {
      const p = d.profiles.get(r.user_id);
      const colour = personColour(p, i);
      return `<a class="podium-row" style="--c:${PODIUM[i]}" href="participante.html?user=${r.user_id}"><span class="p">${r.position}</span>${avatar(p, 36, { ring: colour })}<span class="name">${identHtml(p)}</span><span class="pts">${r.total_points}</span></a>`;
    })
    .join("")}</div>`;
}

function rulesCard(d: SeasonData): string {
  const r = d.rules;
  return `<div class="home-scores">
    <div><span class="eyebrow">Posición exacta</span><b>${r.position_exact}</b></div>
    <div><span class="eyebrow">A una posición</span><b>${r.position_near}</b></div>
    <div><span class="eyebrow">Victorias exactas</span><b>${r.wins_exact}</b></div>
    <div><span class="eyebrow">A una victoria</span><b>${r.wins_near}</b></div>
  </div>
  <p class="muted" style="margin-top:12px">Un X2 por categoría duplica los puntos de esa fila.</p>`;
}

function f1Card(d: SeasonData): string {
  const drivers = d.standings.filter((s) => s.kind === "driver").slice(0, 5);
  if (drivers.length) {
    return `<div class="peek">${drivers
      .map((s) => {
        const drv = d.drivers.find((x) => String(x.driver_number) === s.entry);
        return `<div class="peek-row"><span class="pos">${s.position}</span>${flagMark(drv?.country_code, drv?.acronym)}<span class="grow"><b>${esc(drv?.full_name ?? s.entry)}</b></span><b>${s.points}</b></div>`;
      })
      .join("")}</div>`;
  }
  const upcoming = validRaces(d.races).filter((r) => r.status === "programada").slice(0, 4);
  if (!upcoming.length) return `<p class="muted">El campeonato real aparece cuando se corre la primera carrera.</p>`;
  return `<div class="peek">${upcoming
    .map(
      (r) => `<div class="peek-row">${placeFlag(r.country)}<span class="grow"><b>R${r.round ?? "—"} · ${esc(r.country ?? r.location)}</b><small>${esc(r.name)}</small></span><span class="dim">${fmtDate(r.date_start)}</span></div>`,
    )
    .join("")}</div>`;
}

function hallCard(champions: Pick<HallChampion, "year" | "champion">[]): string {
  const list = (champions.length ? champions : HALL_FALLBACK).slice(0, 4);
  return `<div class="hall">${list.map((c) => `<a href="historial.html"><span class="y">${c.year}</span><span class="n${crownYear() === c.year ? " is-crown" : ""}">${esc(c.champion)}</span></a>`).join("")}</div>`;
}

function people(d: SeasonData): string {
  const ids = confirmedIds(d);
  if (!ids.length) return `<p class="muted">Cuando un administrador confirme una participación, la ficha aparece en la galería.</p>`;
  const pos = new Map(d.prode.map((r) => [r.user_id, r]));
  const sorted = [...ids].sort((a, b) => (pos.get(a)?.position ?? 999) - (pos.get(b)?.position ?? 999));
  return `<div class="peek people-home">${sorted
    .slice(0, 8)
    .map((id, i) => {
      const p = d.profiles.get(id);
      const r = pos.get(id);
      const colour = personColour(p, i);
      const line = d.sealed ? "Puntos ocultos" : r ? `P${r.position} · ${r.total_points} pts` : "Sin puntos todavía";
      return `<a class="peek-row" style="--c:${colour}" href="participante.html?user=${id}">${avatar(p, 44, { ring: colour })}<span class="grow">${identHtml(p)}<small>${line}</small></span></a>`;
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
  const [loaded, champions] = await Promise.all([loadSeason(season), loadChampions()]);
  const d = sealPublic(loaded);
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
    ${d.sealed ? sealedBanner(d.sealedLabels) : ""}
    <section class="block grid-2">
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Calendario</span><h2>Próximo Gran Premio</h2></div><a class="more" href="resultados.html">F1 Real →</a></div>${nextRace(d)}</div>
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Prode</span><h2>Podio actual</h2></div><a class="more" href="clasificacion.html">Tabla completa →</a></div>${podium(d)}</div>
    </section>
    ${
      chart.labels.length
        ? `<section class="block panel">
      <div class="panel-head"><div><span class="eyebrow">Fecha a fecha</span><h2>Evolución del prode</h2></div><a class="more" href="noticias.html">Diario →</a><a class="more" href="evolucion.html">Ver evolución →</a></div>
      ${lineChart({ ...chart, mode: "position" })}
    </section>`
        : ""
    }
    <section class="block grid-2">
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Cómo se juega</span><h2>Reglamento</h2></div><a class="more" href="reglamento.html">Ver reglas →</a></div>${rulesCard(d)}</div>
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Campeonato oficial</span><h2>F1 Real</h2></div><a class="more" href="resultados.html">Ver resultados →</a></div>${f1Card(d)}</div>
    </section>
    <section class="block grid-2">
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">Ediciones anteriores</span><h2>Historial</h2></div><a class="more" href="historial.html">Salón completo →</a></div>${hallCard(champions)}</div>
      <div class="panel"><div class="panel-head"><div><span class="eyebrow">${confirmed} confirmados</span><h2>Protagonistas</h2></div><a class="more" href="protagonistas.html">Ver galería →</a></div>${people(d)}</div>
    </section>
    <a class="gala-teaser" href="gala.html"><span><span class="eyebrow">Ceremonia</span><b>Modo gala</b><span class="muted">La carrera por el título, el podio y el campeón, en pantalla completa.</span></span><span class="more">Abrir →</span></a>
  </div>`;
  countdown($("#cd")!, closeAt(d));
});
