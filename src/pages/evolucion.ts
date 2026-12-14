import { lineChart } from "../lib/chart";
import { getSeason, loadSeason, sealPublic } from "../lib/data";
import { boot } from "../lib/layout";
import { $, $$, empty, esc, pageHead, sealedBanner } from "../lib/ui";
import { historySeries } from "../lib/widgets";

const SUBTITLE =
  "Cada punto es una fotografía real de la tabla después de un Gran Premio. Los puntos son la proyección acumulada del prode, no una suma de carreras.";

boot("evolucion", async ({ main }) => {
  const season = await getSeason();
  if (!season) {
    main.innerHTML = pageHead("Fecha a fecha", "Evolución", SUBTITLE) + empty("calendar", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, tus predicciones van a aparecer acá.");
    return;
  }
  const d = sealPublic(await loadSeason(season));
  const note = d.sealed ? sealedBanner(d.sealedLabels) : "";
  const h = historySeries(d);
  if (!h.labels.length) {
    main.innerHTML = pageHead("Fecha a fecha", "Evolución", SUBTITLE) + note + `<div class="panel">${empty("chart", d.sealed ? "Puntos ocultos" : "Todavía no hay fechas procesadas", d.sealed ? "El gráfico vuelve cuando el administrador publique los puntos." : "El gráfico se construye con los resultados reales almacenados después de cada Gran Premio.")}</div>`;
    return;
  }
  let mode: "position" | "points" = "position";
  const visible = new Set(h.series.map((s) => s.id));

  main.innerHTML = `${pageHead("Fecha a fecha", "Evolución", SUBTITLE)}
    ${note}
    <div class="panel">
      <div class="panel-head">
        <div class="tabs" role="tablist">
          <button role="tab" data-mode="position" aria-selected="true">Posiciones</button>
          <button role="tab" data-mode="points" aria-selected="false">Puntos</button>
        </div>
        <span class="chip">${h.labels.length} ${h.labels.length === 1 ? "fecha" : "fechas"}</span>
      </div>
      <div id="chart"></div>
      <div class="series-chips">${h.series
        .map((s) => {
          const crown = s.labelColor === "var(--gold-ink)";
          return `<button class="series-chip" data-id="${s.id}" style="--c:${s.color}" aria-pressed="true"><i></i><b class="who-name${crown ? " is-crown" : ""}"${crown ? "" : ` style="color:${esc(s.color)}"`}>${esc(s.name)}</b></button>`;
        })
        .join("")}</div>
    </div>`;

  const render = () => {
    const source = mode === "position" ? h.series : h.points;
    $("#chart")!.innerHTML = lineChart({
      labels: h.labels,
      titles: h.titles,
      mode,
      series: source.filter((s) => visible.has(s.id)).map((s) => ({ ...s, suffix: "" })),
    });
  };
  render();

  $$<HTMLButtonElement>("[data-mode]").forEach((b) =>
    b.addEventListener("click", () => {
      mode = b.dataset.mode as typeof mode;
      $$("[data-mode]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      render();
    }),
  );
  $$<HTMLButtonElement>(".series-chip").forEach((b) =>
    b.addEventListener("click", () => {
      const id = b.dataset.id!;
      if (visible.has(id)) visible.delete(id);
      else visible.add(id);
      b.setAttribute("aria-pressed", String(visible.has(id)));
      render();
    }),
  );
});
