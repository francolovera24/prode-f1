import { getSeason, loadSeason, personColour, sealPublic, type ProdeRow } from "../lib/data";
import { boot } from "../lib/layout";
import { identHtml } from "../lib/marks";
import { $, $$, avatar, downloadCsv, empty, esc, movement, pageHead, sealedBanner } from "../lib/ui";

type Tab = "general" | "pilotos" | "constructores";
const KEY: Record<Tab, keyof ProdeRow> = { general: "total_points", pilotos: "driver_points", constructores: "team_points" };

/** Reordena por la columna de la pestaña y renumera (empate = misma posición) */
function rank(rows: ProdeRow[], tab: Tab): (ProdeRow & { shown: number })[] {
  if (tab === "general") return rows.map((r) => ({ ...r, shown: r.position }));
  const k = KEY[tab];
  const sorted = [...rows].sort((a, b) => Number(b[k]) - Number(a[k]) || a.position - b.position);
  let pos = 0;
  return sorted.map((r, i) => {
    if (i === 0 || Number(sorted[i - 1][k]) !== Number(r[k])) pos = i + 1;
    return { ...r, shown: pos };
  });
}

boot("clasificacion", async ({ me, main }) => {
  const season = await getSeason();
  if (!season) {
    main.innerHTML = pageHead("Campeonato", "Clasificación") + empty("calendar", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, tus predicciones van a aparecer acá.");
    return;
  }
  const d = sealPublic(await loadSeason(season));
  let tab: Tab = "general";
  const name = (id: string) => d.profiles.get(id)?.display_name ?? "Participante";

  main.innerHTML = `${pageHead("Campeonato", "Clasificación", esc(season.name), d.prode.length ? `<button class="btn btn-sm" id="csv">Exportar CSV</button>` : "")}
    ${d.sealed ? sealedBanner(d.sealedLabels) : ""}
    <div class="tabs" role="tablist">
      <button role="tab" data-tab="general" aria-selected="true">General</button>
      <button role="tab" data-tab="pilotos" aria-selected="false">Pilotos</button>
      <button role="tab" data-tab="constructores" aria-selected="false">Constructores</button>
    </div>
    <div class="panel" id="board"></div>`;

  const render = () => {
    if (!d.prode.length) {
      $("#board")!.innerHTML = d.sealed
        ? empty("lock", "Puntos ocultos", "La tabla vuelve cuando el administrador publique los puntos.")
        : empty("table", "Sin clasificación todavía", "La tabla arranca cuando se procese el primer Gran Premio.");
      return;
    }
    $("#board")!.innerHTML = `<div class="table-wrap"><table class="data"><thead><tr>
      <th>Pos</th><th>Participante</th><th class="r">Pilotos</th><th class="r">Constructores</th><th class="r">Total</th><th class="c">Var.</th>
    </tr></thead><tbody>${rank(d.prode, tab)
      .map((r) => {
        const p = d.profiles.get(r.user_id);
        const colour = personColour(p, 0);
        return `<tr class="${r.user_id === me?.id ? "me" : ""}"><td class="pos">${r.shown}</td>
          <td><a class="who" href="participante.html?user=${r.user_id}" style="--c:${colour}">${avatar(p, 32, { ring: colour })}${identHtml(p)}</a></td>
          <td class="r">${r.driver_points}</td><td class="r">${r.team_points}</td><td class="r total">${r.total_points}</td><td class="c">${movement(r.movement)}</td></tr>`;
      })
      .join("")}</tbody></table></div>`;
  };
  render();

  $$<HTMLButtonElement>(".tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      tab = b.dataset.tab as Tab;
      $$(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      render();
    }),
  );
  $("#csv")?.addEventListener("click", () =>
    downloadCsv(`f1-prode-clasificacion-${tab}.csv`, [
      ["Posición", "Participante", "Puntos pilotos", "Puntos constructores", "Total"],
      ...rank(d.prode, tab).map((r) => [r.shown, name(r.user_id), r.driver_points, r.team_points, r.total_points]),
    ]),
  );
});
