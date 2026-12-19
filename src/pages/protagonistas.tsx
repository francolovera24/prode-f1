import { confirmedIds, getSeason, loadSeason, personColour, sealPublic } from "../lib/data";
import { notifyIdentity, seasonHref } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Avatar, Empty, ErrorBox, Ident, PageHead, SealedBanner } from "../react/ui";

function ProtagonistasPage() {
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
        <PageHead eyebrow="Galería" title="Los protagonistas" />
        <Empty ico="calendar" title="Todavía no hay temporada activa" desc="Cuando el administrador configure la temporada, tus predicciones van a aparecer acá." />
      </>
    );
  }
  const { season, d } = data;
  const ids = confirmedIds(d);
  const pos = new Map(d.prode.map((r) => [r.user_id, r]));
  const sorted = [...ids].sort(
    (a, b) => (pos.get(a)?.position ?? 999) - (pos.get(b)?.position ?? 999) || (d.profiles.get(a)?.display_name ?? "").localeCompare(d.profiles.get(b)?.display_name ?? ""),
  );
  const head = (
    <PageHead
      eyebrow="Galería"
      title="Los protagonistas"
      subtitle={`${ids.length} ${ids.length === 1 ? "participante confirmado" : "participantes confirmados"} en ${season.name}.`}
    />
  );
  if (!ids.length) {
    return (
      <>
        {head}
        <div className="panel">
          <Empty ico="users" title="La grilla se está armando" desc="Cuando los participantes confirmen sus predicciones, sus fichas aparecen en esta galería." />
        </div>
      </>
    );
  }
  return (
    <>
      {head}
      {d.sealed ? <SealedBanner /> : null}
      <div className="people">
        {sorted.map((id, i) => {
          const p = d.profiles.get(id);
          const r = pos.get(id);
          const colour = personColour(p, i);
          return (
            <a key={id} className="person" style={{ ["--c" as string]: colour }} href={seasonHref(`participante.html?user=${id}`)}>
              <div className="bar" />
              {p?.race_number != null ? <span className="num">#{p.race_number}</span> : null}
              <div className="body">
                <Avatar p={p} size={84} ring={colour} />
                <h3>
                  <Ident p={p} />
                </h3>
                <span className="team">{p?.favorite_team ?? "Sin escudería favorita"}</span>
              </div>
              <div className="foot">
                <span>
                  Posición <b>{d.sealed ? "Oculto" : r ? `P${r.position}` : "—"}</b>
                </span>
                <span>
                  Puntos <b>{d.sealed ? "Oculto" : (r?.total_points ?? 0)}</b>
                </span>
              </div>
            </a>
          );
        })}
      </div>
    </>
  );
}

mount(
  <Boot active="protagonistas">
    {() => <ProtagonistasPage />}
  </Boot>,
);
