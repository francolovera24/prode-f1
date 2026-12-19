import { useState } from "react";
import { colourOf, getSeason, loadSeason, teamColour } from "../lib/data";
import { fmtDateTime } from "../lib/ui";
import { notifyIdentity } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Chip, Crest, Empty, ErrorBox, Flag, PageHead, PlaceFlag } from "../react/ui";

const SUBTITLE = "Puntos oficiales del campeonato, distintos de los puntos del prode. Fuente: OpenF1.";

function ResultadosPage() {
  const [tab, setTab] = useState<"driver" | "team">("driver");
  const { data, error } = useSeasonPage(async () => {
    const season = await getSeason();
    if (!season) return { season: null, d: null };
    const d = await loadSeason(season);
    notifyIdentity();
    return { season, d };
  });
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;
  if (!data.season || !data.d) {
    return (
      <>
        <PageHead eyebrow="Fórmula 1" title="Resultados reales" subtitle={SUBTITLE} />
        <Empty ico="calendar" title="Todavía no hay temporada activa" desc="Cuando el administrador configure la temporada, tus predicciones van a aparecer acá." />
      </>
    );
  }
  const { season, d } = data;
  const sync = d.sync;
  const rows = d.standings.filter((s) => s.kind === tab);
  return (
    <>
      <PageHead eyebrow="Fórmula 1" title="Resultados reales" subtitle={SUBTITLE} />
      <div className="sync-bar">
        <span>
          Última sincronización: <b>{fmtDateTime(sync?.last_success_at)}</b>
        </span>
        <span>
          GP procesado: <b>{sync?.last_processed_race ? `R${sync.last_processed_round} · ${sync.last_processed_race}` : "—"}</b>
        </span>
        {sync?.provisional ? <Chip text="Resultados provisionales" kind="chip-gold" dot /> : null}
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" type="button" aria-selected={tab === "driver"} onClick={() => setTab("driver")}>
          Pilotos
        </button>
        <button role="tab" type="button" aria-selected={tab === "team"} onClick={() => setTab("team")}>
          Constructores
        </button>
      </div>
      <div className="panel">
        {!rows.length ? (
          <Empty ico="flag" title="Sin datos oficiales todavía" desc="La clasificación real aparece cuando la temporada arranca y la API publica los primeros resultados." />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Pos</th>
                  <th>{tab === "driver" ? "Piloto" : "Constructor"}</th>
                  {tab === "driver" ? <th>Escudería</th> : null}
                  <th className="r">Puntos</th>
                  <th className="r">Victorias</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  if (tab === "driver") {
                    const drv = d.drivers.find((x) => String(x.driver_number) === s.entry);
                    const c = colourOf(drv?.team_colour);
                    return (
                      <tr key={s.entry}>
                        <td className="pos">{s.position}</td>
                        <td>
                          <span className="who">
                            <Flag raw={drv?.country_code} acronym={drv?.acronym} />
                            <span className="team-bar" style={{ background: c }} />
                            <span>
                              <b>{drv?.full_name ?? `#${s.entry}`}</b>
                              <small>
                                #{s.entry} · {drv?.acronym ?? ""}
                              </small>
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="who">
                            <Crest team={drv?.team_name} />
                            {drv?.team_name ?? "—"}
                          </span>
                        </td>
                        <td className="r total">{s.points}</td>
                        <td className="r" style={{ color: "var(--gold)", fontWeight: 700 }}>
                          {s.wins}
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <tr key={s.entry}>
                      <td className="pos">{s.position}</td>
                      <td>
                        <span className="who">
                          <Crest team={s.entry} />
                          <span className="team-bar" style={{ background: teamColour(d.teams, s.entry) }} />
                          <b>{s.entry}</b>
                        </span>
                      </td>
                      <td className="r total">{s.points}</td>
                      <td className="r" style={{ color: "var(--gold)", fontWeight: 700 }}>
                        {s.wins}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <section className="block panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{season.name}</span>
            <h2>Calendario</h2>
          </div>
        </div>
        {d.races.length ? (
          <div className="calendar">
            {d.races.map((r) => (
              <div key={r.session_key} className="cal-row">
                <PlaceFlag country={r.country} />
                <div className="grow">
                  <b>{r.name}</b>
                  <small>
                    {r.round ? `Ronda ${r.round}` : "Sin ronda"} · {r.country ?? r.location} · {fmtDateTime(r.date_start)}
                  </small>
                </div>
                {r.status === "disputada" ? <Chip text="Disputada" kind="chip-green" /> : r.status === "cancelada" ? <Chip text="Cancelada" kind="chip-red" /> : <Chip text="Programada" />}
              </div>
            ))}
          </div>
        ) : (
          <Empty ico="calendar" title="Calendario sin publicar" desc="OpenF1 todavía no publicó las carreras de esta temporada." />
        )}
      </section>
    </>
  );
}

mount(
  <Boot active="resultados">
    {() => <ResultadosPage />}
  </Boot>,
);
