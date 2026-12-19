import { closeAt, confirmedIds, getSeason, loadSeason, personColour, sealPublic, seasonBadge, validRaces, type SeasonData } from "../lib/data";
import { loadChampions, type HallChampion } from "../lib/hall";
import { crownYear } from "../lib/marks";
import { historySeries } from "../lib/widgets";
import { fmtDate, fmtDateTime } from "../lib/ui";
import { LineChartView } from "../react/chart";
import { notifyIdentity, seasonHref } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Avatar, Chip, Countdown, Empty, ErrorBox, Flag, Ident, PlaceFlag, SealedBanner } from "../react/ui";

const HALL_FALLBACK = [
  { year: 2026, champion: "Ferra" },
  { year: 2025, champion: "Piña" },
  { year: 2024, champion: "Juampi" },
  { year: 2023, champion: "Churri" },
];
const PODIUM = ["var(--gold)", "var(--silver)", "var(--bronze)"];

function NextRace({ d }: { d: SeasonData }) {
  const r = validRaces(d.races).find((x) => x.status === "programada");
  if (!r) {
    return (
      <Empty
        ico="calendar"
        title="Sin próximo Gran Premio"
        desc={d.races.length ? "La temporada ya no tiene carreras por disputar." : "OpenF1 todavía no publicó el calendario de esta temporada."}
      />
    );
  }
  return (
    <div className="next-gp">
      <span className="eyebrow">Ronda {r.round ?? "—"}</span>
      <h3>{r.name}</h3>
      {r.sprint ? <Chip text="Sprint" kind="chip-gold" /> : null}
      <dl className="kv">
        <dt>Circuito</dt>
        <dd>{r.circuit ?? r.location}</dd>
        <dt>País</dt>
        <dd>{r.country ?? "—"}</dd>
        <dt>Largada</dt>
        <dd>{fmtDateTime(r.date_start)} (hora ARG)</dd>
      </dl>
    </div>
  );
}

function Podium({ d }: { d: SeasonData }) {
  const top = d.prode.slice(0, 3);
  if (!top.length) return <p className="muted">{d.sealed ? "El podio está oculto." : "La tabla se arma con el primer Gran Premio."}</p>;
  return (
    <div className="podium-list">
      {top.map((r, i) => {
        const p = d.profiles.get(r.user_id);
        const colour = personColour(p, i);
        return (
          <a key={r.user_id} className="podium-row" style={{ ["--c" as string]: PODIUM[i] }} href={seasonHref(`participante.html?user=${r.user_id}`)}>
            <span className="p">{r.position}</span>
            <Avatar p={p} size={36} ring={colour} />
            <span className="name">
              <Ident p={p} />
            </span>
            <span className="pts">{r.total_points}</span>
          </a>
        );
      })}
    </div>
  );
}

function RulesCard({ d }: { d: SeasonData }) {
  const r = d.rules;
  return (
    <>
      <div className="home-scores">
        <div>
          <span className="eyebrow">Posición exacta</span>
          <b>{r.position_exact}</b>
        </div>
        <div>
          <span className="eyebrow">A una posición</span>
          <b>{r.position_near}</b>
        </div>
        <div>
          <span className="eyebrow">Victorias exactas</span>
          <b>{r.wins_exact}</b>
        </div>
        <div>
          <span className="eyebrow">A una victoria</span>
          <b>{r.wins_near}</b>
        </div>
      </div>
      <p className="muted" style={{ marginTop: 12 }}>
        Un X2 por categoría duplica los puntos de esa fila.
      </p>
    </>
  );
}

function F1Card({ d }: { d: SeasonData }) {
  const drivers = d.standings.filter((s) => s.kind === "driver").slice(0, 5);
  if (drivers.length) {
    return (
      <div className="peek">
        {drivers.map((s) => {
          const drv = d.drivers.find((x) => String(x.driver_number) === s.entry);
          return (
            <div key={s.entry} className="peek-row">
              <span className="pos">{s.position}</span>
              <Flag raw={drv?.country_code} acronym={drv?.acronym} />
              <span className="grow">
                <b>{drv?.full_name ?? s.entry}</b>
              </span>
              <b>{s.points}</b>
            </div>
          );
        })}
      </div>
    );
  }
  const upcoming = validRaces(d.races).filter((r) => r.status === "programada").slice(0, 4);
  if (!upcoming.length) return <p className="muted">El campeonato real aparece cuando se corre la primera carrera.</p>;
  return (
    <div className="peek">
      {upcoming.map((r) => (
        <div key={r.session_key} className="peek-row">
          <PlaceFlag country={r.country} />
          <span className="grow">
            <b>
              R{r.round ?? "—"} · {r.country ?? r.location}
            </b>
            <small>{r.name}</small>
          </span>
          <span className="dim">{fmtDate(r.date_start)}</span>
        </div>
      ))}
    </div>
  );
}

function HallCard({ champions }: { champions: Pick<HallChampion, "year" | "champion">[] }) {
  const list = (champions.length ? champions : HALL_FALLBACK).slice(0, 4);
  return (
    <div className="hall">
      {list.map((c) => (
        <a key={c.year} href={seasonHref("historial.html")}>
          <span className="y">{c.year}</span>
          <span className={`n${crownYear() === c.year ? " is-crown" : ""}`}>{c.champion}</span>
        </a>
      ))}
    </div>
  );
}

function People({ d }: { d: SeasonData }) {
  const ids = confirmedIds(d);
  if (!ids.length) return <p className="muted">Cuando un administrador confirme una participación, la ficha aparece en la galería.</p>;
  const pos = new Map(d.prode.map((r) => [r.user_id, r]));
  const sorted = [...ids].sort((a, b) => (pos.get(a)?.position ?? 999) - (pos.get(b)?.position ?? 999));
  return (
    <div className="peek people-home">
      {sorted.slice(0, 8).map((id, i) => {
        const p = d.profiles.get(id);
        const r = pos.get(id);
        const colour = personColour(p, i);
        const line = d.sealed ? "Puntos ocultos" : r ? `P${r.position} · ${r.total_points} pts` : "Sin puntos todavía";
        return (
          <a key={id} className="peek-row" style={{ ["--c" as string]: colour }} href={seasonHref(`participante.html?user=${id}`)}>
            <Avatar p={p} size={44} ring={colour} />
            <span className="grow">
              <Ident p={p} />
              <small>{line}</small>
            </span>
          </a>
        );
      })}
    </div>
  );
}

function IndexPage({ loggedIn }: { loggedIn: boolean }) {
  const { data, error } = useSeasonPage(async () => {
    const season = await getSeason();
    if (!season) return { season: null, d: null, champions: [] as HallChampion[] };
    const [loaded, champions] = await Promise.all([loadSeason(season), loadChampions()]);
    notifyIdentity();
    return { season, d: sealPublic(loaded), champions };
  });
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;
  if (!data.season || !data.d) {
    return (
      <div className="container">
        <Empty ico="calendar" title="Todavía no hay temporada activa" desc="Cuando el administrador configure la temporada, tus predicciones van a aparecer acá." />
      </div>
    );
  }
  const { season, d, champions } = data;
  const badge = seasonBadge(d);
  const enrolled = d.enrollments.length;
  const confirmed = confirmedIds(d).length;
  const played = d.races.filter((r) => r.status === "disputada").length;
  const chart = historySeries(d, 6);
  return (
    <>
      <section className="hero carbon-grid">
        <div className="speed speed-lines" />
        <div className="container inner">
          <div>
            <Chip text={badge.label} kind={badge.kind} dot />
            <span className="eyebrow" style={{ display: "block", marginTop: 18 }}>
              {season.name}
            </span>
            <h1>
              F1 PRODE<span className="year gold-text">{season.year}</span>
            </h1>
            <p className="lead">Predecí la clasificación final de pilotos y constructores, apostá tus X2 y seguí la temporada de Fórmula 1 carrera por fecha contra tus amigos.</p>
            <div className="ctas">
              <a className="btn btn-primary" href={seasonHref("clasificacion.html")}>
                Ver clasificación
              </a>
              {loggedIn ? (
                <a className="btn" href={seasonHref("mis-predicciones.html")}>
                  Mis predicciones
                </a>
              ) : (
                <a className="btn" href={seasonHref("register.html")}>
                  Sumarme al prode
                </a>
              )}
            </div>
          </div>
          <div className="panel hero-panel">
            <span className="eyebrow">Cierre de inscripciones · Hora ARG</span>
            <Countdown target={closeAt(d)} />
            <p className="muted" style={{ fontSize: 13 }}>
              {closeAt(d) ? fmtDateTime(closeAt(d)) : ""}
            </p>
          </div>
        </div>
      </section>
      <div className="container">
        <div className="metrics">
          <div className="metric">
            <span className="eyebrow">Inscriptos</span>
            <b>{enrolled}</b>
          </div>
          <div className="metric">
            <span className="eyebrow">Confirmados</span>
            <b>{confirmed}</b>
          </div>
          <div className="metric">
            <span className="eyebrow">Pendientes</span>
            <b>{enrolled - confirmed}</b>
          </div>
          <div className="metric">
            <span className="eyebrow">Carreras disputadas</span>
            <b>{played}</b>
          </div>
        </div>
        {d.sealed ? <SealedBanner /> : null}
        <section className="block grid-2">
          <div className="panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Calendario</span>
                <h2>Próximo Gran Premio</h2>
              </div>
              <a className="more" href={seasonHref("resultados.html")}>
                F1 Real →
              </a>
            </div>
            <NextRace d={d} />
          </div>
          <div className="panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Prode</span>
                <h2>Podio actual</h2>
              </div>
              <a className="more" href={seasonHref("clasificacion.html")}>
                Tabla completa →
              </a>
            </div>
            <Podium d={d} />
          </div>
        </section>
        {chart.labels.length ? (
          <section className="block panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Fecha a fecha</span>
                <h2>Evolución del prode</h2>
              </div>
              <a className="more" href={seasonHref("noticias.html")}>
                Diario →
              </a>
              <a className="more" href={seasonHref("evolucion.html")}>
                Ver evolución →
              </a>
            </div>
            <LineChartView {...chart} mode="position" />
          </section>
        ) : null}
        <section className="block grid-2">
          <div className="panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Cómo se juega</span>
                <h2>Reglamento</h2>
              </div>
              <a className="more" href={seasonHref("reglamento.html")}>
                Ver reglas →
              </a>
            </div>
            <RulesCard d={d} />
          </div>
          <div className="panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Campeonato oficial</span>
                <h2>F1 Real</h2>
              </div>
              <a className="more" href={seasonHref("resultados.html")}>
                Ver resultados →
              </a>
            </div>
            <F1Card d={d} />
          </div>
        </section>
        <section className="block grid-2">
          <div className="panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Ediciones anteriores</span>
                <h2>Historial</h2>
              </div>
              <a className="more" href={seasonHref("historial.html")}>
                Salón completo →
              </a>
            </div>
            <HallCard champions={champions} />
          </div>
          <div className="panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">{confirmed} confirmados</span>
                <h2>Protagonistas</h2>
              </div>
              <a className="more" href={seasonHref("protagonistas.html")}>
                Ver galería →
              </a>
            </div>
            <People d={d} />
          </div>
        </section>
        <a className="gala-teaser" href={seasonHref("gala.html")}>
          <span>
            <span className="eyebrow">Ceremonia</span>
            <b>Modo gala</b>
            <span className="muted">La carrera por el título, el podio y el campeón, en pantalla completa.</span>
          </span>
          <span className="more">Abrir →</span>
        </a>
      </div>
    </>
  );
}

mount(
  <Boot active="index" flush>
    {(me) => <IndexPage loggedIn={Boolean(me)} />}
  </Boot>,
);
