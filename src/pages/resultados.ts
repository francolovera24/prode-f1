import { colourOf, getSeason, loadSeason, teamColour } from "../lib/data";
import { crestMark, flagMark, placeFlag } from "../lib/identity";
import { boot } from "../lib/layout";
import { $, $$, chip, empty, esc, fmtDateTime, pageHead } from "../lib/ui";

const SUBTITLE = "Puntos oficiales del campeonato, distintos de los puntos del prode. Fuente: OpenF1.";
const NO_DATA = () => empty("flag", "Sin datos oficiales todavía", "La clasificación real aparece cuando la temporada arranca y la API publica los primeros resultados.");

boot("resultados", async ({ main }) => {
  const season = await getSeason();
  if (!season) {
    main.innerHTML = pageHead("Fórmula 1", "Resultados reales", SUBTITLE) + empty("calendar", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, tus predicciones van a aparecer acá.");
    return;
  }
  const d = await loadSeason(season);
  const sync = d.sync;
  let tab: "driver" | "team" = "driver";

  main.innerHTML = `${pageHead("Fórmula 1", "Resultados reales", SUBTITLE)}
    <div class="sync-bar">
      <span>Última sincronización: <b>${fmtDateTime(sync?.last_success_at)}</b></span>
      <span>GP procesado: <b>${sync?.last_processed_race ? `R${sync.last_processed_round} · ${esc(sync.last_processed_race)}` : "—"}</b></span>
      ${sync?.provisional ? chip("Resultados provisionales", "chip-gold", true) : ""}
    </div>
    <div class="tabs" role="tablist">
      <button role="tab" data-tab="driver" aria-selected="true">Pilotos</button>
      <button role="tab" data-tab="team" aria-selected="false">Constructores</button>
    </div>
    <div class="panel" id="table"></div>
    <section class="block panel">
      <div class="panel-head"><div><span class="eyebrow">${esc(season.name)}</span><h2>Calendario</h2></div></div>
      ${
        d.races.length
          ? `<div class="calendar">${d.races
              .map(
                (r) => `<div class="cal-row">${placeFlag(r.country)}<div class="grow"><b>${esc(r.name)}</b><small>${r.round ? `Ronda ${r.round}` : "Sin ronda"} · ${esc(r.country ?? r.location)} · ${fmtDateTime(r.date_start)}</small></div>
                ${r.status === "disputada" ? chip("Disputada", "chip-green") : r.status === "cancelada" ? chip("Cancelada", "chip-red") : chip("Programada")}</div>`,
              )
              .join("")}</div>`
          : empty("calendar", "Calendario sin publicar", "OpenF1 todavía no publicó las carreras de esta temporada.")
      }
    </section>`;

  const render = () => {
    const rows = d.standings.filter((s) => s.kind === tab);
    if (!rows.length) {
      $("#table")!.innerHTML = NO_DATA();
      return;
    }
    $("#table")!.innerHTML = `<div class="table-wrap"><table class="data"><thead><tr>
      <th>Pos</th><th>${tab === "driver" ? "Piloto" : "Constructor"}</th>${tab === "driver" ? "<th>Escudería</th>" : ""}<th class="r">Puntos</th><th class="r">Victorias</th>
    </tr></thead><tbody>${rows
      .map((s) => {
        if (tab === "driver") {
          const drv = d.drivers.find((x) => String(x.driver_number) === s.entry);
          const c = colourOf(drv?.team_colour);
          return `<tr><td class="pos">${s.position}</td><td><span class="who">${flagMark(drv?.country_code, drv?.acronym)}<span class="team-bar" style="background:${c}"></span><span><b>${esc(drv?.full_name ?? `#${s.entry}`)}</b><small>#${esc(s.entry)} · ${esc(drv?.acronym ?? "")}</small></span></span></td>
            <td><span class="who">${crestMark(drv?.team_name)}${esc(drv?.team_name ?? "—")}</span></td><td class="r total">${s.points}</td><td class="r" style="color:var(--gold);font-weight:700">${s.wins}</td></tr>`;
        }
        return `<tr><td class="pos">${s.position}</td><td><span class="who">${crestMark(s.entry)}<span class="team-bar" style="background:${teamColour(d.teams, s.entry)}"></span><b>${esc(s.entry)}</b></span></td>
          <td class="r total">${s.points}</td><td class="r" style="color:var(--gold);font-weight:700">${s.wins}</td></tr>`;
      })
      .join("")}</tbody></table></div>`;
  };
  render();
  $$<HTMLButtonElement>(".tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      tab = b.dataset.tab as typeof tab;
      $$(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      render();
    }),
  );
});
