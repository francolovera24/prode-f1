import { useState } from "react";
import { getSeason, loadSeason, personColour, sealPublic, type ProdeRow } from "../lib/data";
import { downloadCsv } from "../lib/ui";
import { notifyIdentity, seasonHref } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Avatar, Empty, ErrorBox, Ident, Loading, Movement, PageHead, SealedBanner } from "../react/ui";

type Tab = "general" | "pilotos" | "constructores";
const KEY: Record<Tab, keyof ProdeRow> = { general: "total_points", pilotos: "driver_points", constructores: "team_points" };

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

function ClasificacionPage({ meId }: { meId?: string }) {
  const [tab, setTab] = useState<Tab>("general");
  const { data, error } = useSeasonPage(async () => {
    const season = await getSeason();
    if (!season) return { season: null, d: null };
    const d = sealPublic(await loadSeason(season));
    notifyIdentity();
    return { season, d };
  });
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading label="Cargando la clasificación…" />;
  if (!data.season || !data.d) {
    return (
      <>
        <PageHead eyebrow="Campeonato" title="Clasificación" />
        <Empty ico="calendar" title="Todavía no hay temporada activa" desc="Cuando el administrador configure la temporada, tus predicciones van a aparecer acá." />
      </>
    );
  }
  const { season, d } = data;
  const name = (id: string) => d.profiles.get(id)?.display_name ?? "Participante";
  const rows = rank(d.prode, tab);
  return (
    <>
      <PageHead
        eyebrow="Campeonato"
        title="Clasificación"
        subtitle={season.name}
        actions={
          d.prode.length ? (
            <button
              className="btn btn-sm"
              type="button"
              onClick={() =>
                downloadCsv(`f1-prode-clasificacion-${tab}.csv`, [
                  ["Posición", "Participante", "Puntos pilotos", "Puntos constructores", "Total"],
                  ...rows.map((r) => [r.shown, name(r.user_id), r.driver_points, r.team_points, r.total_points]),
                ])
              }
            >
              Exportar CSV
            </button>
          ) : null
        }
      />
      {d.sealed ? <SealedBanner /> : null}
      <div className="tabs" role="tablist">
        {(["general", "pilotos", "constructores"] as Tab[]).map((id) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}>
            {id === "general" ? "General" : id === "pilotos" ? "Pilotos" : "Constructores"}
          </button>
        ))}
      </div>
      <div className="panel">
        {!d.prode.length ? (
          d.sealed ? (
            <Empty ico="lock" title="Puntos ocultos" desc="La tabla vuelve cuando el administrador publique los puntos." />
          ) : (
            <Empty ico="table" title="Sin clasificación todavía" desc="La tabla arranca cuando se procese el primer Gran Premio." />
          )
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Pos</th>
                  <th>Participante</th>
                  <th className="r">Pilotos</th>
                  <th className="r">Constructores</th>
                  <th className="r">Total</th>
                  <th className="c">Var.</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const p = d.profiles.get(r.user_id);
                  const colour = personColour(p, 0);
                  return (
                    <tr key={r.user_id} className={r.user_id === meId ? "me" : ""}>
                      <td className="pos">{r.shown}</td>
                      <td>
                        <a className="who" href={seasonHref(`participante.html?user=${r.user_id}`)} style={{ ["--c" as string]: colour }}>
                          <Avatar p={p} size={32} ring={colour} />
                          <Ident p={p} />
                        </a>
                      </td>
                      <td className="r">{r.driver_points}</td>
                      <td className="r">{r.team_points}</td>
                      <td className="r total">{r.total_points}</td>
                      <td className="c">
                        <Movement n={r.movement} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

mount(
  <Boot active="clasificacion">
    {(me) => <ClasificacionPage meId={me?.id} />}
  </Boot>,
);
