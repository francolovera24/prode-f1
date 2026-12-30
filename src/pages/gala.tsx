import { rankingRows, type Prediction, type Ranking } from "../../supabase/functions/_shared/scoring.ts";
import { disposeChart, paintChart } from "../lib/chart";
import {
  confirmedIds,
  driverLabel,
  getSeason,
  isOpen,
  loadPredictions,
  loadSeason,
  personColour,
  teamColour,
  type ProdeRow,
  type SeasonData,
} from "../lib/data";
import { asRanking } from "../lib/h2h";
import { currentProfile } from "../lib/layout";
import { crownedYear, identHtml, registerCrown, titleYears, wireTrophies } from "../lib/marks";
import { configured } from "../lib/sb";
import { $, avatar, empty, errorBox, esc } from "../lib/ui";
import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { historySeries } from "../lib/widgets";

const SEGMENT_MS = 1100;
const MEDAL = ["var(--gold)", "var(--silver)", "var(--bronze)"];
const MEDAL_NAME = ["Medalla de oro", "Medalla de plata", "Medalla de bronce"];

interface Slide {
  section: string;
  html: string;
}

interface Ranked extends ProdeRow {
  shown: number;
}

function rankBy(rows: ProdeRow[], key: "driver_points" | "team_points" | "total_points"): Ranked[] {
  if (key === "total_points") return rows.map((r) => ({ ...r, shown: r.position }));
  const sorted = [...rows].sort((a, b) => Number(b[key]) - Number(a[key]) || a.position - b.position);
  let pos = 0;
  return sorted.map((r, i) => {
    if (i === 0 || Number(sorted[i - 1][key]) !== Number(r[key])) pos = i + 1;
    return { ...r, shown: pos };
  });
}

function titleSlide(kicker: string, title: string, subtitle: string, tone: "race" | "gold" = "race"): string {
  return `<div class="slide gala-hero ${tone}">
    <div class="gala-hero-copy">
      <div class="gala-kicker"><i></i>${kicker}</div>
      <h1>${title}</h1>
      <p>${subtitle}</p>
    </div>
    <div class="gala-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  </div>`;
}

function greens(n: number): string {
  return `<em>${n} ${n === 1 ? "verde" : "verdes"}</em>`;
}

function slides(
  d: SeasonData,
  admin: boolean,
  preds: Map<string, Prediction>,
  predsLocked: boolean,
): Slide[] {
  const name = (id: string) => identHtml(d.profiles.get(id));
  const display = (id: string) => esc(d.profiles.get(id)?.display_name ?? "Participante");
  const noTable = `<div class="slide">${empty("trophy", "Sin clasificación todavía", "La tabla arranca cuando se procese el primer Gran Premio.")}</div>`;
  const ids = confirmedIds(d);
  const t = d.prode;
  const year = d.season.year;
  const done = d.season.status === "finalizada";
  const drivers = rankBy(t, "driver_points");
  const teams = rankBy(t, "team_points");
  const out: Slide[] = [];

  out.push({
    section: "Gran gala",
    html: titleSlide("Gala de premiación", `F1 Prode<br>Awards ${year}`, "Pilotos / Equipos / Clasificación general"),
  });
  out.push({
    section: "Apertura",
    html: `<div class="slide gala-lights-slide">
      <h1>Se apagan las luces…</h1>
      <div class="gala-lights" aria-hidden="true">${"<i></i>".repeat(5)}</div>
      <p>Y empieza la gala del Prode F1 ${year}</p>
    </div>`,
  });

  const people = ids
    .map((id, i) => {
      const person = d.profiles.get(id);
      const colour = personColour(person, i);
      return `<article class="gala-person" style="--c:${colour}"><i></i>${avatar(person, 52, { square: true })}<b>${display(id)}</b></article>`;
    })
    .join("");
  out.push({
    section: "Participantes",
    html: `<div class="slide gala-block">
      <div class="gala-kicker"><i></i>Participantes</div>
      <h2>Los protagonistas</h2>
      <p class="gala-sub">${ids.length} ${ids.length === 1 ? "forma" : "formas"} de leer el campeonato</p>
      ${ids.length ? `<div class="gala-people">${people}</div>` : empty("users", "La grilla se está armando", "Cuando los participantes confirmen sus predicciones, sus fichas aparecen en esta galería.")}
    </div>`,
  });

  if (predsLocked) {
    out.push({
      section: "Predicciones",
      html: `<div class="slide">${empty("lock", "Predicciones bajo llave", "Las apuestas originales se publican cuando cierran las inscripciones.")}</div>`,
    });
  } else if (ids.length) {
    out.push({
      section: "Predicciones",
      html: titleSlide("Predicciones", "Predicciones<br>completas", "Las apuestas originales de cada participante"),
    });
    const ordered = [...ids].sort((a, b) => (d.profiles.get(a)?.display_name ?? "").localeCompare(d.profiles.get(b)?.display_name ?? "", "es"));
    for (const id of ordered) {
      const pred = preds.get(id);
      out.push({
        section: "Predicciones originales",
        html: pred
          ? predictionSlide(d, id, pred)
          : `<div class="slide">${empty("flag", display(id), "Este participante no cargó predicciones para la temporada.")}</div>`,
      });
    }
  }

  if (!t.length) {
    out.push({ section: "Clasificación", html: noTable });
  } else {
    out.push({
      section: "Categoría 01",
      html: titleSlide("Categoría 01", "Campeonato<br>de pilotos", `La precisión para anticipar el orden de los ${d.drivers.length || 22} pilotos.`),
    });
    out.push({ section: "Pilotos", html: categoryTable("Pilotos", "Clasificación de pilotos", "Puntaje obtenido en la categoría", drivers, "driver_points", name) });
    out.push({ section: "Premio de categoría", html: categoryWinners(d, drivers, "driver_points", done ? "Ganador de pilotos" : "Líder de pilotos", "Categoría pilotos") });

    out.push({
      section: "Categoría 02",
      html: titleSlide("Categoría 02", "Campeonato<br>de equipos", `La lectura estratégica de las ${d.teams.length || 11} escuderías.`),
    });
    out.push({ section: "Equipos", html: categoryTable("Equipos", "Clasificación de equipos", "Puntaje obtenido en la categoría", teams, "team_points", name) });
    out.push({ section: "Premio de categoría", html: categoryWinners(d, teams, "team_points", done ? "Ganador de equipos" : "Líder de equipos", "Categoría equipos") });

    const last = t[t.length - 1];
    if (t.length > 3 && last) {
      const p = d.profiles.get(last.user_id);
      out.push({
        section: "El descendido",
        html: `<div class="slide">${awardCard({
          place: `P${last.position}`,
          medal: "El último de la parrilla",
          kicker: "El descendido",
          who: name(last.user_id),
          photo: avatar(p, 168, { square: true, cls: "gala-photo" }),
          points: last.total_points,
          extra: greens(last.exact_positions),
          quote: p?.tagline ? `“${esc(p.tagline)}”` : "",
          tone: "down",
        })}</div>`,
      });
    }

    const rest = t.length > 3 ? t.slice(3, -1) : [];
    out.push({
      section: "Clasificación general",
      html: rest.length
        ? generalTable("Fuera del podio", `Los puestos P4 a P${rest[rest.length - 1].position} · el podio todavía no se revela.`, rest, name, false)
        : `<div class="slide gala-block"><div class="gala-kicker"><i></i>Fuera del podio</div><h2>${t.length <= 3 ? "Todos al podio" : "Sin puestos intermedios"}</h2><p class="gala-sub">${t.length <= 3 ? "Este año no hubo nadie fuera de los tres primeros." : "Entre el podio y el último puesto no quedó nadie más."}</p></div>`,
    });

    const aspirants = t.slice(0, 3);
    out.push({
      section: "La carrera por el título",
      html: `<div class="slide gala-block">
        <div class="gala-kicker gold"><i></i>La carrera por el título</div>
        <h2>Los aspirantes a la corona</h2>
        <div class="gala-aspirants">${aspirants
          .map((r) => {
            const p = d.profiles.get(r.user_id);
            return `<article>${avatar(p, 148, { square: true, cls: "gala-photo" })}<b>${display(r.user_id)}</b></article>`;
          })
          .join("")}</div>
      </div>`,
    });
    out.push({
      section: "Fecha a fecha",
      html: `<div class="slide gala-block">
        <div class="gala-kicker"><i></i>Fecha a fecha</div>
        <h2>La carrera por el título</h2>
        <div id="race-chart"></div>
        <button class="btn btn-sm" id="play">Pausar</button>
      </div>`,
    });

    if (t[2]) out.push({ section: "Tercer puesto", html: podiumAward(d, t[2], 2) });
    if (t[1]) out.push({ section: "Subcampeón", html: podiumAward(d, t[1], 1) });
    out.push({
      section: "El momento más esperado",
      html: titleSlide("El momento más esperado", "Y el<br>campeón es…", "", "gold"),
    });
    if (t[0]) out.push({ section: "Campeón", html: championSlide(d, admin, t[0], year) });
    out.push({
      section: "Parrilla general",
      html: generalTable("Parrilla general", "Suma de puntos de Pilotos y Equipos.", t, name, true),
    });
    out.push({
      section: "Podio final",
      html: `<div class="slide gala-block">
        <div class="gala-kicker gold"><i></i>${esc(d.season.name)}</div>
        <h2>Podio final</h2>
        <div class="final-podium">${t
          .slice(0, 3)
          .map((r, i) => {
            const p = d.profiles.get(r.user_id);
            return `<div class="h${i + 1}" style="--c:${MEDAL[i]}">${avatar(p, 72, { square: true, cls: "gala-photo" })}<span class="n">${name(r.user_id)}</span><span class="pts">${r.total_points} pts ${greens(r.exact_positions)}</span><span class="p">P${i + 1}</span></div>`;
          })
          .join("")}</div>
      </div>`,
    });
  }

  out.push({
    section: "Cierre",
    html: `<div class="slide gala-close"><h1>Muchas gracias</h1><h2>Nos vemos en ${year + 1}</h2></div>`,
  });
  return out;
}

function categoryTable(
  kicker: string,
  title: string,
  sub: string,
  rows: Ranked[],
  key: "driver_points" | "team_points",
  name: (id: string) => string,
): string {
  return `<div class="slide gala-block">
    <div class="gala-kicker"><i></i>${esc(kicker)}</div>
    <h2>${esc(title)}</h2>
    <p class="gala-sub">${esc(sub)}</p>
    <div class="gala-table-wrap"><table class="gala-table">
      <thead><tr><th>Pos.</th><th>Participante</th><th>Puntos</th></tr></thead>
      <tbody>${rows
        .map((r) => `<tr class="${r.shown === 1 ? "lead" : ""}"><td>P${r.shown}</td><td>${name(r.user_id)}</td><td>${r[key]}</td></tr>`)
        .join("")}</tbody>
    </table></div>
  </div>`;
}

function generalTable(title: string, sub: string, rows: ProdeRow[], name: (id: string) => string, highlight: boolean): string {
  return `<div class="slide gala-block">
    <div class="gala-kicker ${highlight ? "gold" : ""}"><i></i>Clasificación general</div>
    <h2>${esc(title)}</h2>
    <p class="gala-sub">${esc(sub)}</p>
    <div class="gala-table-wrap"><table class="gala-table wide">
      <thead><tr><th>Pos.</th><th>Participante</th><th>Pilotos</th><th>Equipos</th><th>Total</th></tr></thead>
      <tbody>${rows
        .map(
          (r) => `<tr class="${highlight && r.position === 1 ? "lead" : ""}">
            <td>P${r.position}</td><td>${name(r.user_id)}</td><td>${r.driver_points}</td><td>${r.team_points}</td>
            <td>${r.total_points} ${greens(r.exact_positions)}</td>
          </tr>`,
        )
        .join("")}</tbody>
    </table></div>
  </div>`;
}

function categoryWinners(d: SeasonData, rows: Ranked[], key: "driver_points" | "team_points", title: string, category: string): string {
  const winners = rows.filter((r) => r.shown === 1);
  if (!winners.length) return `<div class="slide">${empty("trophy", "Sin ganador todavía", "Esta categoría se define con la clasificación.")}</div>`;
  return `<div class="slide gala-winners">${winners
    .map((r) => {
      const p = d.profiles.get(r.user_id);
      return awardCard({
        place: "P1",
        medal: category,
        kicker: winners.length > 1 ? `${title} · empate` : title,
        who: identHtml(p),
        photo: avatar(p, 168, { square: true, cls: "gala-photo" }),
        points: r[key],
        extra: "",
        quote: p?.tagline ? `“${esc(p.tagline)}”` : "",
        tone: "gold",
      });
    })
    .join("")}</div>`;
}

function podiumAward(d: SeasonData, row: ProdeRow, index: number): string {
  const p = d.profiles.get(row.user_id);
  const labels = ["Campeón del prode", "Subcampeón", "Tercer puesto"];
  return `<div class="slide">${awardCard({
    place: `P${index + 1}`,
    medal: MEDAL_NAME[index],
    kicker: labels[index],
    who: identHtml(p),
    photo: avatar(p, 168, { square: true, cls: "gala-photo" }),
    points: row.total_points,
    extra: greens(row.exact_positions),
    quote: p?.tagline ? `“${esc(p.tagline)}”` : "",
    tone: index === 0 ? "gold" : index === 1 ? "silver" : "bronze",
  })}</div>`;
}

function championSlide(d: SeasonData, admin: boolean, row: ProdeRow, year: number): string {
  const p = d.profiles.get(row.user_id);
  const already = crownedYear(year, row.user_id);
  const again = titleYears(row.user_id).length > 0;
  const canCrown = admin && d.season.status === "finalizada" && !already;
  const fx = canCrown ? `<div class="crown-fx" aria-hidden="true">${Array.from({ length: 16 }, (_, n) => `<i style="--i:${n}"></i>`).join("")}</div>` : "";
  const action = canCrown
    ? `<p class="crown-caption">${again ? "Revalidación del título" : "Transferencia de la corona"}</p><button class="btn btn-gold" id="crown-btn" type="button">${again ? "Revalidar el título" : "Coronar oficialmente"}</button>`
    : already
      ? `<p class="gala-sub">Campeón vigente</p>`
      : "";
  return `<div class="slide crown-slide" data-user="${esc(row.user_id)}" data-year="${year}" data-again="${again ? "1" : "0"}">
    ${awardCard({
      place: "P1",
      medal: MEDAL_NAME[0],
      kicker: `Campeón del prode ${year}`,
      who: identHtml(p),
      photo: avatar(p, 168, { square: true, cls: "gala-photo" }),
      points: row.total_points,
      extra: greens(row.exact_positions),
      quote: p?.tagline ? `“${esc(p.tagline)}”` : "",
      tone: "gold",
    })}
    ${fx}${action}
  </div>`;
}

function awardCard(opts: {
  place: string;
  medal: string;
  kicker: string;
  who: string;
  photo: string;
  points: number;
  extra: string;
  quote: string;
  tone: "gold" | "silver" | "bronze" | "down";
}): string {
  return `<article class="gala-award ${opts.tone}">
    <div class="gala-award-side">
      <b>${esc(opts.place)}</b>
      ${opts.photo}
      <span>${esc(opts.medal)}</span>
    </div>
    <div class="gala-award-body">
      <div class="gala-kicker ${opts.tone === "down" ? "" : "gold"}"><i></i>${esc(opts.kicker)}</div>
      <h2>${opts.who}</h2>
      ${opts.quote ? `<p class="gala-quote">${opts.quote}</p>` : ""}
      <p class="gala-score"><strong>${opts.points} pts</strong>${opts.extra}</p>
    </div>
  </article>`;
}

function predictionSlide(d: SeasonData, userId: string, pred: Prediction): string {
  return `<div class="slide gala-block gala-pred-slide">
    <div class="gala-kicker"><i></i>Predicciones originales</div>
    <h2>${esc(d.profiles.get(userId)?.display_name ?? "Participante")}</h2>
    <div class="gala-pred">
      ${predTable(d, "Pilotos", pred.drivers, "driver")}
      ${predTable(d, "Equipos", pred.teams, "team")}
    </div>
    <div class="gala-x2s">
      ${x2Note(d, pred.drivers, "driver", "X2 pilotos")}
      ${x2Note(d, pred.teams, "team", "X2 equipos")}
    </div>
  </div>`;
}

function predTable(d: SeasonData, title: string, ranking: Ranking, kind: "driver" | "team"): string {
  const rows = rankingRows(ranking);
  return `<div>
    <h3>${title}</h3>
    <div class="gala-table-wrap compact"><table class="gala-table compact">
      <thead><tr><th>Pos.</th><th>${kind === "driver" ? "Piloto" : "Equipo"}</th><th>Vic.</th></tr></thead>
      <tbody>${rows
        .map((row) => {
          const label = kind === "driver" ? driverLabel(d.drivers, row.ref) : { name: row.ref, short: row.ref, colour: teamColour(d.teams, row.ref) };
          return `<tr class="${row.x2 ? "x2" : ""}"><td>${row.position}</td><td><span class="team-bar" style="background:${esc(label.colour)}"></span>${esc(label.short || label.name)}${row.x2 ? " · X2" : ""}</td><td>${row.wins}</td></tr>`;
        })
        .join("")}</tbody>
    </table></div>
  </div>`;
}

function x2Note(d: SeasonData, ranking: Ranking, kind: "driver" | "team", label: string): string {
  const row = rankingRows(ranking).find((item) => item.x2);
  if (!row) return `<div class="gala-x2"><span>${label}</span><b>Sin X2</b></div>`;
  const who = kind === "driver" ? driverLabel(d.drivers, row.ref).short : row.ref;
  return `<div class="gala-x2"><span>${label}</span><b>${esc(who)} · P${row.position} · ${row.wins} VIC</b></div>`;
}

async function loadPreds(year: number, locked: boolean): Promise<Map<string, Prediction>> {
  const preds = new Map<string, Prediction>();
  if (locked) return preds;
  for (const row of await loadPredictions(year)) {
    const drivers = asRanking(row.drivers);
    const teams = asRanking(row.teams);
    if (drivers && teams) preds.set(row.user_id, { drivers, teams });
  }
  return preds;
}

async function main() {
  if (!configured) return;
  try {
    const season = await getSeason();
    if (!season) {
      $("#stage")!.innerHTML = empty("calendar", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, tus predicciones van a aparecer acá.");
      return;
    }
    wireTrophies();
    const me = await currentProfile();
    let data = await loadSeason(season);
    if (data.season.conceal_finale) {
      $("#stage")!.innerHTML = empty("lock", "La gala está bajo llave", "El campeón, los puntos y el diario se revelan cuando el administrador publique los puntos.");
      $("#prev")?.setAttribute("hidden", "");
      $("#next")?.setAttribute("hidden", "");
      return;
    }
    const admin = me?.role === "admin";
    let predsLocked = isOpen(data) && !admin;
    let preds = await loadPreds(season.year, predsLocked);
    let list = slides(data, admin, preds, predsLocked);
    let h = historySeries(data, 8);
    let i = 0;
    let frame = 0;
    let playing = true;
    let raf = 0;
    let elapsed = 0;
    let lastTick = 0;
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    const seasonLabel = $("#gala-season");
    if (seasonLabel) seasonLabel.textContent = `Temporada ${season.year}  /  Gala de premiación`;

    const drawChart = () => {
      const el = $("#race-chart");
      if (!el) return;
      if (!h.labels.length) {
        disposeChart(el);
        el.innerHTML = empty("chart", "Todavía no hay fechas procesadas", "El gráfico se construye con los resultados reales almacenados después de cada Gran Premio.");
        return;
      }
      paintChart(el, { labels: h.labels, titles: h.titles, series: h.series, mode: "position", upto: frame, animate: false });
    };
    const stop = () => clearTimeout(raf);
    const animate = (now = performance.now()) => {
      stop();
      const races = h.labels.length;
      if (!playing || races < 2) return;
      if (!lastTick) lastTick = now;
      elapsed += now - lastTick;
      lastTick = now;
      const span = (races - 1) * SEGMENT_MS;
      const t = Math.min(elapsed, span);
      const seg = t / SEGMENT_MS;
      const index = Math.floor(seg);
      const frac = seg - index;
      frame = Math.min(races, 1 + index + (frac > 0 ? ease(frac) : 0));
      drawChart();
      if (t >= span) {
        playing = false;
        frame = races;
        drawChart();
        const play = $("#play");
        if (play) play.textContent = "Reproducir";
        return;
      }
      raf = window.setTimeout(() => animate(), 16);
    };

    const show = (n: number) => {
      i = Math.max(0, Math.min(list.length - 1, n));
      const slide = list[i];
      $("#stage")!.innerHTML = slide.html;
      const section = $("#gala-section");
      if (section) section.textContent = slide.section;
      const num = $("#gala-num");
      if (num) num.textContent = String(i + 1).padStart(2, "0");
      $("#dots")!.innerHTML = list.length <= 14 ? list.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("") : "";
      $<HTMLButtonElement>("#prev")!.disabled = i === 0;
      $<HTMLButtonElement>("#next")!.disabled = i === list.length - 1;
      stop();
      if ($("#race-chart")) {
        const races = h.labels.length;
        elapsed = 0;
        lastTick = 0;
        frame = races ? 1 : 0;
        playing = races > 1 && !reduceMotion;
        if (reduceMotion && races) frame = races;
        drawChart();
        const play = $<HTMLButtonElement>("#play")!;
        play.hidden = races < 2;
        play.textContent = playing ? "Pausar" : "Reproducir";
        play.addEventListener("click", () => {
          if (frame >= races) {
            elapsed = 0;
            frame = 1;
          }
          playing = !playing;
          lastTick = 0;
          play.textContent = playing ? "Pausar" : "Reproducir";
          if (playing) animate();
          else stop();
        });
        if (playing) animate();
      }
      const crown = $<HTMLButtonElement>("#crown-btn");
      crown?.addEventListener("click", () => {
        void (async () => {
          const slideEl = crown.closest(".crown-slide");
          const userId = slideEl?.getAttribute("data-user") ?? "";
          const year = Number(slideEl?.getAttribute("data-year"));
          const person = data.profiles.get(userId);
          const row = data.prode.find((item) => item.user_id === userId);
          crown.disabled = true;
          slideEl?.classList.add("crowning");
          await new Promise((resolve) => window.setTimeout(resolve, reduceMotion ? 0 : 1500));
          try {
            await registerCrown({
              year,
              userId,
              champion: (person?.display_name ?? "Campeón").slice(0, 40),
              teamName: person?.favorite_team ?? null,
              points: row?.total_points ?? null,
              position: row?.position ?? null,
            });
            data = await loadSeason(season, { fresh: true });
            h = historySeries(data, 8);
            predsLocked = isOpen(data) && !admin;
            preds = await loadPreds(season.year, predsLocked);
            list = slides(data, true, preds, predsLocked);
            const next = list.findIndex((item) => item.html.includes("crown-slide"));
            show(next < 0 ? 0 : next);
          } catch (error) {
            slideEl?.classList.remove("crowning");
            crown.disabled = false;
            crown.insertAdjacentHTML("afterend", errorBox(error));
          }
        })();
      });
    };
    $("#prev")!.addEventListener("click", () => show(i - 1));
    $("#next")!.addEventListener("click", () => show(i + 1));
    document.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") show(i + 1);
      else if (e.key === "ArrowLeft") show(i - 1);
      else if (e.key === "Escape") location.href = "index.html";
    });
    show(0);
  } catch (e) {
    $("#stage")!.innerHTML = errorBox(e);
  }
}

function GalaApp() {
  useEffect(() => {
    void main();
  }, []);
  if (!configured) {
    return <div dangerouslySetInnerHTML={{ __html: errorBox(new Error("Falta configurar Supabase en assets/config.js.")) }} />;
  }
  return (
    <div className="gala carbon-grid">
      <header className="gala-head">
        <span className="gala-brand">
          <i />
          F1 / PRODE AWARDS
        </span>
        <span className="gala-section" id="gala-section">
          Gran gala
        </span>
        <a className="btn btn-sm exit" href="index.html">
          Salir
        </a>
      </header>
      <div className="stage" id="stage" />
      <div className="bar-bottom">
        <button className="btn btn-sm" id="prev">
          Anterior
        </button>
        <div className="gala-nav-mid">
          <span className="gala-season" id="gala-season">
            Gala de premiación
          </span>
          <div className="dots" id="dots" />
        </div>
        <span className="gala-num" id="gala-num">
          01
        </span>
        <button className="btn btn-sm btn-gold" id="next">
          Siguiente
        </button>
      </div>
    </div>
  );
}

const app = document.getElementById("app");
if (app) createRoot(app).render(<GalaApp />);
