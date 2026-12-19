import { rankingRows, type Ranking } from "../../supabase/functions/_shared/scoring.ts";
import { driverLabel, getSeason, isOpen, loadPredictions, loadSeason, personColour, sealPublic, teamColour, type SeasonData } from "../lib/data";
import { isDefending, palmaresHtml } from "../lib/marks";
import { Html, notifyIdentity } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Avatar, Chip, Crest, Empty, ErrorBox, Flag, Ident, SealedBanner } from "../react/ui";
import { icon } from "../lib/icons";

function PredictionColumn({ d, title, r, kind }: { d: SeasonData; title: string; r: Ranking; kind: "driver" | "team" }) {
  const real = new Map(d.standings.filter((s) => s.kind === kind).map((s) => [s.entry, s]));
  return (
    <div>
      <h3 style={{ fontSize: 20, marginBottom: 10 }}>{title}</h3>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Pos</th>
              <th>{kind === "driver" ? "Piloto" : "Constructor"}</th>
              <th className="r">Vict. pred.</th>
              <th className="r">Vict. real</th>
              <th className="r">Puesto</th>
            </tr>
          </thead>
          <tbody>
            {rankingRows(r).map((row) => {
              const label = kind === "driver" ? driverLabel(d.drivers, row.ref) : { name: row.ref, colour: teamColour(d.teams, row.ref) };
              const drv = d.drivers.find((x) => String(x.driver_number) === row.ref);
              const actual = real.get(row.ref);
              const hit = actual != null && actual.wins > 0 && actual.wins === row.wins;
              return (
                <tr key={row.ref}>
                  <td className="pos">{row.position}</td>
                  <td>
                    <span className="who">
                      {kind === "driver" ? <Flag raw={drv?.country_code} acronym={drv?.acronym} /> : <Crest team={row.ref} />}
                      <span className="team-bar" style={{ background: label.colour }} />
                      <b>{label.name}</b>
                      {row.x2 ? <span className="x2-tag">X2</span> : null}
                    </span>
                  </td>
                  <td className="r win-pred">{row.wins}</td>
                  <td className={`r win-real${hit ? " hit" : ""}`}>{actual ? actual.wins : "—"}</td>
                  <td className="r">{actual ? `P${actual.position}` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ParticipantePage({ meRole }: { meRole?: string }) {
  const userId = new URLSearchParams(location.search).get("user") ?? "";
  const { data, error } = useSeasonPage(async () => {
    const season = await getSeason();
    if (!season) return { season: null, d: null, pred: null };
    const d = sealPublic(await loadSeason(season));
    notifyIdentity();
    const open = isOpen(d);
    if (open && meRole !== "admin") return { season, d, pred: null };
    const [pred] = await loadPredictions(season.year, userId);
    return { season, d, pred: pred ?? null };
  });
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;
  if (!data.season || !data.d) {
    return <Empty ico="calendar" title="Todavía no hay temporada activa" desc="Cuando el administrador configure la temporada, tus predicciones van a aparecer acá." />;
  }
  const { season, d, pred } = data;
  const p = d.profiles.get(userId);
  if (!p) return <Empty ico="user" title="Participante no encontrado" desc="El enlace no corresponde a ningún participante del prode." />;
  const idx = d.prode.findIndex((r) => r.user_id === userId);
  const row = d.prode[idx];
  const colour = personColour(p, Math.max(idx, 0));
  const defending = isDefending(userId);
  const hist = d.history.filter((h) => h.user_id === userId).sort((a, b) => b.round - a.round);
  const best = hist.length ? Math.min(...hist.map((h) => h.position)) : null;
  const leader = hist.filter((h) => h.position === 1).length;
  const open = isOpen(d);
  const enrolled = d.enrollments.some((e) => e.user_id === userId);
  const locked = open && meRole !== "admin";
  return (
    <>
      {d.sealed ? <SealedBanner /> : null}
      <section className={`profile-hero${defending ? " is-defending" : ""}`} style={{ ["--c" as string]: colour }}>
        <div className="band speed-lines" style={{ backgroundColor: `${colour}22` }} />
        <div className="content">
          <Avatar p={p} size={112} ring={colour} />
          <div style={{ flex: 1, minWidth: 200 }}>
            {p.race_number != null ? <span style={{ font: "italic 800 26px/1 var(--font-display)", color: colour }}>#{p.race_number}</span> : null}
            <h1>
              <Ident p={p} />
            </h1>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              {d.sealed ? <Chip text="Puntos ocultos" /> : row ? <Chip text={`P${row.position} · ${row.total_points} pts`} /> : <Chip text="Sin puntos todavía" />}
            </div>
          </div>
        </div>
        <div style={{ padding: "0 20px 22px" }}>
          <p className="identity-line">
            <Crest team={p.favorite_team} />
            <span className="swatch" style={{ background: colour }} />
            <span>{p.favorite_team ?? "Sin escudería favorita"}</span>
            <span className="dim">·</span>
            <span>{p.favorite_driver ?? "Sin piloto favorito"}</span>
          </p>
          {p.tagline ? <p className="quote">“{p.tagline}”</p> : null}
          {p.bio ? <p style={{ marginTop: 12, whiteSpace: "pre-line" }}>{p.bio}</p> : null}
        </div>
      </section>
      <div className="stats">
        <div className="metric">
          <span className="eyebrow">Puntos pilotos</span>
          <b>{d.sealed ? "Oculto" : (row?.driver_points ?? 0)}</b>
        </div>
        <div className="metric">
          <span className="eyebrow">Puntos constructores</span>
          <b>{d.sealed ? "Oculto" : (row?.team_points ?? 0)}</b>
        </div>
        <div className="metric">
          <span className="eyebrow">Mejor posición</span>
          <b>{d.sealed ? "Oculto" : best ? `P${best}` : "—"}</b>
        </div>
        <div className="metric">
          <span className="eyebrow">Fechas como líder</span>
          <b>{d.sealed ? "Oculto" : leader}</b>
        </div>
      </div>
      <Html html={palmaresHtml(userId)} as="div" />
      <section className="block panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">Temporada completa</span>
            <h2>Predicciones</h2>
          </div>
        </div>
        {locked ? (
          <div className="lock-card">
            <Html html={icon.lock} />
            <p>Las predicciones se publican cuando cierran las inscripciones.</p>
          </div>
        ) : pred ? (
          <div className="summary-cols">
            <PredictionColumn d={d} title="Pilotos" r={pred.drivers} kind="driver" />
            <PredictionColumn d={d} title="Constructores" r={pred.teams} kind="team" />
          </div>
        ) : (
          <Empty ico="flag" title="Sin predicciones" desc={enrolled ? "Este participante no cargó predicciones para la temporada." : "Este participante no se inscribió en esta temporada."} />
        )}
      </section>
      <section className="block panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{season.name}</span>
            <h2>Historial de fechas</h2>
          </div>
        </div>
        {hist.length ? (
          <div className="list">
            {hist.map((h) => (
              <div key={h.round} className="list-row">
                <div className="grow">
                  <b>
                    R{h.round} · {h.race_name ?? "Gran Premio"}
                  </b>
                </div>
                <span className="chip">P{h.position}</span>
                <b>{h.total_points} pts</b>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            ico="chart"
            title={d.sealed ? "Puntos ocultos" : "Todavía no hay fechas procesadas"}
            desc={d.sealed ? "El historial vuelve cuando el administrador publique los puntos." : "El gráfico se construye con los resultados reales almacenados después de cada Gran Premio."}
          />
        )}
      </section>
    </>
  );
}

mount(
  <Boot active="participante">
    {(me) => <ParticipantePage meRole={me?.role} />}
  </Boot>,
);
