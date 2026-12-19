import { getSeason, loadSeason, personColour, type Profile, type SeasonData } from "../lib/data";
import { seasonStories } from "../lib/news-build";
import type { NewsBoardRow, NewsStory, SeasonNote } from "../lib/news";
import { notifyIdentity, seasonHref } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Avatar, Empty, ErrorBox, Ident, Loading, PageHead, SealedBanner } from "../react/ui";

function Dossier({ notes }: { notes: SeasonNote[] }) {
  if (!notes.length) return null;
  return (
    <section className="news-dossier">
      {notes.map((note) => (
        <article key={`${note.kicker}-${note.title}`} className="news-note">
          <p className="news-kicker">{note.kicker}</p>
          <p className={note.script ? "script-name" : "news-stat"}>{note.title}</p>
          <p>{note.text}</p>
        </article>
      ))}
    </section>
  );
}

function Article({ story, lead }: { story: NewsStory; lead: boolean }) {
  const hot = story.level >= 3 ? " hot" : "";
  const paras = story.body.split(/(?<=\.)\s+/).filter((line) => line && line !== story.facts);
  return (
    <article className={lead ? "news-lead" : "news-side"}>
      <p className={`news-kicker${hot}`}>{story.kicker}</p>
      <h3>{story.headline}</h3>
      {paras.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <p className="news-facts">
        <span>La cifra</span>
        {story.facts}
      </p>
    </article>
  );
}

function face(profile: Profile | undefined, name: string, colour: string): Pick<Profile, "display_name" | "avatar_url" | "chart_color"> {
  return { display_name: profile?.display_name || name, avatar_url: profile?.avatar_url ?? null, chart_color: colour };
}

function Board({ rows, d }: { rows: NewsBoardRow[]; d: SeasonData }) {
  return (
    <div className="news-table-wrap">
      <table className="news-board">
        <caption>La tabla después de esta fecha</caption>
        <thead>
          <tr>
            <th>P</th>
            <th>Participante</th>
            <th>Pts</th>
            <th>Fecha</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const profile = d.profiles.get(row.userId);
            const colour = personColour(profile, index);
            const moved = row.from != null && row.from !== row.position ? `P${row.from} a P${row.position}` : "Mantiene";
            const delta = row.delta > 0 ? `+${row.delta}` : String(row.delta);
            return (
              <tr key={row.userId}>
                <td className="news-pos">{row.position}</td>
                <td>
                  <a className="who" href={seasonHref(`participante.html?user=${row.userId}`)} style={{ ["--c" as string]: colour }}>
                    <Avatar p={face(profile, row.name, colour)} size={32} ring={colour} />
                    {profile ? <Ident p={profile} /> : <b className="who-name">{row.name}</b>}
                  </a>
                </td>
                <td className="news-pts">{row.points}</td>
                <td className={`news-delta ${row.delta > 0 ? "up" : row.delta < 0 ? "down" : ""}`}>
                  <b>{delta}</b>
                  <small>{moved}</small>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Edition({ list, d, current }: { list: NewsStory[]; d: SeasonData; current: boolean }) {
  const lead = list.find((story) => story.board) ?? list[0];
  const sides = list.filter((story) => story !== lead && story.kind !== "brief");
  const briefs = list.filter((story) => story.kind === "brief");
  const body = (
    <>
      <div className="news-spread">
        <Article story={lead} lead />
        {lead.board ? <Board rows={lead.board} d={d} /> : null}
      </div>
      {sides.length ? (
        <div className="news-rest">
          {sides.map((story) => (
            <Article key={story.id} story={story} lead={false} />
          ))}
        </div>
      ) : null}
      {briefs.length ? (
        <div className="news-briefs">
          <h3>El resto del grupo</h3>
          <div className="news-brief-grid">
            {briefs.map((story) => (
              <Article key={story.id} story={story} lead={false} />
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
  if (current) {
    return (
      <section className="news-issue news-current">
        <header className="news-issue-head">
          <span className="eyebrow">Fecha {lead.round} · última edición</span>
          <h2>{lead.race}</h2>
        </header>
        {body}
      </section>
    );
  }
  return (
    <details className="news-issue">
      <summary>
        <span className="eyebrow">Fecha {lead.round}</span>
        <strong>{lead.race}</strong>
        <em>{lead.headline}</em>
      </summary>
      <div className="news-fold">{body}</div>
    </details>
  );
}

function NoticiasPage() {
  const { data, error } = useSeasonPage(async () => {
    const season = await getSeason();
    if (!season) return { season: null, d: null, stories: [], notes: [] };
    const d = await loadSeason(season);
    notifyIdentity();
    if (d.season.conceal_finale || !d.history.length) return { season, d, stories: [], notes: [] };
    const loaded = await seasonStories(d);
    return { season, d, stories: loaded.stories, notes: loaded.notes };
  });
  const head = <PageHead eyebrow="F1 PRODE NEWS" title="El diario del paddock" subtitle="Crónicas de la tabla. El tono puede gritar; los números, no." />;
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading label="Cargando el diario…" />;
  if (!data.season || !data.d) {
    return (
      <>
        {head}
        <Empty ico="calendar" title="Todavía no hay temporada" desc="Cuando haya un campeonato en juego, el diario va a salir." />
      </>
    );
  }
  const { d, stories, notes } = data;
  if (d.season.conceal_finale) {
    return (
      <>
        {head}
        <SealedBanner />
        <Empty ico="lock" title="Diario bajo llave" desc="Las crónicas y las cifras de la tabla no se publican mientras los puntos estén ocultos." />
      </>
    );
  }
  if (!d.history.length) {
    return (
      <>
        {head}
        <Empty ico="flag" title="Todavía no hay una fecha para contar" desc="El diario arranca cuando se corre el primer Gran Premio y la tabla del prode se mueve." />
      </>
    );
  }
  const rounds = new Map<number, NewsStory[]>();
  for (const story of stories) {
    const list = rounds.get(story.round) ?? [];
    list.push(story);
    rounds.set(story.round, list);
  }
  const issues = [...rounds.values()];
  const [current, ...archive] = issues;
  const played = new Set(d.history.map((row) => row.round)).size;
  return (
    <>
      {head}
      <p className="dim news-disclaimer">El dramatismo es de redacción. Cada nota cierra con la cifra real de la tabla y no toca los puntos del prode.</p>
      <header className="news-mast">
        <p className="news-brand">F1 PRODE NEWS</p>
        <p>
          Temporada {d.season.year} · {played} {played === 1 ? "fecha" : "fechas"} en el archivo
        </p>
      </header>
      <Dossier notes={notes} />
      {current ? <Edition list={current} d={d} current /> : null}
      {archive.length ? (
        <section className="news-archive">
          <h2>Archivo</h2>
          {archive.map((list) => (
            <Edition key={list[0]?.round} list={list} d={d} current={false} />
          ))}
        </section>
      ) : null}
    </>
  );
}

mount(
  <Boot active="noticias">
    {() => <NoticiasPage />}
  </Boot>,
);
