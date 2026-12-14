import { getSeason, loadSeason, personColour, type Profile, type SeasonData } from "../lib/data";
import { boot } from "../lib/layout";
import { seasonStories } from "../lib/news-build";
import type { NewsBoardRow, NewsStory, SeasonNote } from "../lib/news";
import { identHtml } from "../lib/marks";
import { avatar, empty, esc, pageHead, sealedBanner } from "../lib/ui";

boot("noticias", async ({ main }) => {
  const season = await getSeason();
  const head = pageHead("F1 PRODE NEWS", "El diario del paddock", "Crónicas de la tabla. El tono puede gritar; los números, no.");
  if (!season) {
    main.innerHTML = head + empty("calendar", "Todavía no hay temporada", "Cuando haya un campeonato en juego, el diario va a salir.");
    return;
  }
  const d = await loadSeason(season);
  if (d.season.conceal_finale) {
    main.innerHTML = head + sealedBanner() + empty("lock", "Diario bajo llave", "Las crónicas y las cifras de la tabla no se publican mientras los puntos estén ocultos.");
    return;
  }
  if (!d.history.length) {
    main.innerHTML = head + empty("flag", "Todavía no hay una fecha para contar", "El diario arranca cuando se corre el primer Gran Premio y la tabla del prode se mueve.");
    return;
  }
  const { stories, notes } = await seasonStories(d);
  const rounds = new Map<number, NewsStory[]>();
  for (const story of stories) {
    const list = rounds.get(story.round) ?? [];
    list.push(story);
    rounds.set(story.round, list);
  }
  const issues = [...rounds.values()];
  const [current, ...archive] = issues;
  const played = new Set(d.history.map((row) => row.round)).size;
  main.innerHTML = `${head}
    <p class="dim news-disclaimer">El dramatismo es de redacción. Cada nota cierra con la cifra real de la tabla y no toca los puntos del prode.</p>
    <header class="news-mast"><p class="news-brand">F1 PRODE NEWS</p><p>Temporada ${d.season.year} · ${played} ${played === 1 ? "fecha" : "fechas"} en el archivo</p></header>
    ${dossier(notes)}
    ${current ? edition(current, d, true) : ""}
    ${archive.length ? `<section class="news-archive"><h2>Archivo</h2>${archive.map((list) => edition(list, d, false)).join("")}</section>` : ""}`;
});

function dossier(notes: SeasonNote[]): string {
  if (!notes.length) return "";
  return `<section class="news-dossier">${notes.map((note) => `<article class="news-note">
    <p class="news-kicker">${esc(note.kicker)}</p>
    <p class="${note.script ? "script-name" : "news-stat"}">${esc(note.title)}</p>
    <p>${esc(note.text)}</p>
  </article>`).join("")}</section>`;
}

function edition(list: NewsStory[], d: SeasonData, current: boolean): string {
  const lead = list.find((story) => story.board) ?? list[0];
  const sides = list.filter((story) => story !== lead && story.kind !== "brief");
  const briefs = list.filter((story) => story.kind === "brief");
  const body = `<div class="news-spread">
      ${article(lead, true)}
      ${lead.board ? board(lead.board, d) : ""}
    </div>
    ${sides.length ? `<div class="news-rest">${sides.map((story) => article(story, false)).join("")}</div>` : ""}
    ${briefs.length ? `<div class="news-briefs"><h3>El resto del grupo</h3><div class="news-brief-grid">${briefs.map((story) => article(story, false)).join("")}</div></div>` : ""}`;
  if (current) {
    return `<section class="news-issue news-current">
      <header class="news-issue-head"><span class="eyebrow">Fecha ${lead.round} · última edición</span><h2>${esc(lead.race)}</h2></header>
      ${body}
    </section>`;
  }
  return `<details class="news-issue">
    <summary>
      <span class="eyebrow">Fecha ${lead.round}</span>
      <strong>${esc(lead.race)}</strong>
      <em>${esc(lead.headline)}</em>
    </summary>
    <div class="news-fold">${body}</div>
  </details>`;
}

function article(story: NewsStory, lead: boolean): string {
  const hot = story.level >= 3 ? " hot" : "";
  const paras = story.body.split(/(?<=\.)\s+/).filter((line) => line && line !== story.facts);
  return `<article class="${lead ? "news-lead" : "news-side"}">
    <p class="news-kicker${hot}">${esc(story.kicker)}</p>
    <h3>${esc(story.headline)}</h3>
    ${paras.map((line) => `<p>${esc(line)}</p>`).join("")}
    <p class="news-facts"><span>La cifra</span>${esc(story.facts)}</p>
  </article>`;
}

function board(rows: NewsBoardRow[], d: SeasonData): string {
  const body = rows.map((row, index) => {
    const profile = d.profiles.get(row.userId);
    const colour = personColour(profile, index);
    const moved = row.from != null && row.from !== row.position ? `P${row.from} a P${row.position}` : "Mantiene";
    const delta = row.delta > 0 ? `+${row.delta}` : String(row.delta);
    return `<tr>
      <td class="news-pos">${row.position}</td>
      <td><a class="who" href="participante.html?user=${esc(row.userId)}" style="--c:${esc(colour)}">${avatar(face(profile, row.name, colour), 32, { ring: colour })}${profile ? identHtml(profile) : `<b class="who-name">${esc(row.name)}</b>`}</a></td>
      <td class="news-pts">${row.points}</td>
      <td class="news-delta ${row.delta > 0 ? "up" : row.delta < 0 ? "down" : ""}"><b>${delta}</b><small>${moved}</small></td>
    </tr>`;
  }).join("");
  return `<div class="news-table-wrap"><table class="news-board">
    <caption>La tabla después de esta fecha</caption>
    <thead><tr><th>P</th><th>Participante</th><th>Pts</th><th>Fecha</th></tr></thead>
    <tbody>${body}</tbody>
  </table></div>`;
}

function face(profile: Profile | undefined, name: string, colour: string): Pick<Profile, "display_name" | "avatar_url" | "chart_color"> {
  return { display_name: profile?.display_name || name, avatar_url: profile?.avatar_url ?? null, chart_color: colour };
}
