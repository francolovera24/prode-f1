import { useState } from "react";
import { getSeason, loadSeason, sealPublic } from "../lib/data";
import { historySeries } from "../lib/widgets";
import { LineChartView } from "../react/chart";
import { notifyIdentity } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Empty, ErrorBox, PageHead, SealedBanner } from "../react/ui";

const SUBTITLE =
  "Cada punto es una fotografía real de la tabla después de un Gran Premio. Los puntos son la proyección acumulada del prode, no una suma de carreras.";

function EvolucionPage() {
  const [mode, setMode] = useState<"position" | "points">("position");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const { data, error } = useSeasonPage(async () => {
    const season = await getSeason();
    if (!season) return { season: null, d: null };
    const d = sealPublic(await loadSeason(season));
    notifyIdentity();
    return { season, d };
  });
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;
  if (!data.season || !data.d) {
    return (
      <>
        <PageHead eyebrow="Fecha a fecha" title="Evolución" subtitle={SUBTITLE} />
        <Empty ico="calendar" title="Todavía no hay temporada activa" desc="Cuando el administrador configure la temporada, tus predicciones van a aparecer acá." />
      </>
    );
  }
  const d = data.d;
  const h = historySeries(d);
  const note = d.sealed ? <SealedBanner /> : null;
  if (!h.labels.length) {
    return (
      <>
        <PageHead eyebrow="Fecha a fecha" title="Evolución" subtitle={SUBTITLE} />
        {note}
        <div className="panel">
          <Empty
            ico="chart"
            title={d.sealed ? "Puntos ocultos" : "Todavía no hay fechas procesadas"}
            desc={d.sealed ? "El gráfico vuelve cuando el administrador publique los puntos." : "El gráfico se construye con los resultados reales almacenados después de cada Gran Premio."}
          />
        </div>
      </>
    );
  }
  const source = mode === "position" ? h.series : h.points;
  return (
    <>
      <PageHead eyebrow="Fecha a fecha" title="Evolución" subtitle={SUBTITLE} />
      {note}
      <div className="panel">
        <div className="panel-head">
          <div className="tabs" role="tablist">
            <button role="tab" type="button" aria-selected={mode === "position"} onClick={() => setMode("position")}>
              Posiciones
            </button>
            <button role="tab" type="button" aria-selected={mode === "points"} onClick={() => setMode("points")}>
              Puntos
            </button>
          </div>
          <span className="chip">
            {h.labels.length} {h.labels.length === 1 ? "fecha" : "fechas"}
          </span>
        </div>
        <LineChartView
          labels={h.labels}
          titles={h.titles}
          mode={mode}
          series={source.filter((s) => !hidden.has(s.id)).map((s) => ({ ...s, suffix: "" }))}
        />
        <div className="series-chips">
          {h.series.map((s) => {
            const crown = s.labelColor === "var(--gold-ink)";
            const on = !hidden.has(s.id);
            return (
              <button
                key={s.id}
                className="series-chip"
                type="button"
                style={{ ["--c" as string]: s.color }}
                aria-pressed={on}
                onClick={() => {
                  setHidden((prev) => {
                    const next = new Set(prev);
                    if (next.has(s.id)) next.delete(s.id);
                    else next.add(s.id);
                    return next;
                  });
                }}
              >
                <i />
                <b className={`who-name${crown ? " is-crown" : ""}`} style={crown ? undefined : { color: s.color }}>
                  {s.name}
                </b>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

mount(
  <Boot active="evolucion">
    {() => <EvolucionPage />}
  </Boot>,
);
