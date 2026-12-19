import { disposeChart, paintChart } from "../lib/chart";
import { confirmedIds, getSeason, loadSeason, personColour, type SeasonData } from "../lib/data";
import { currentProfile } from "../lib/layout";
import { crownedYear, identHtml, registerCrown, titleYears, wireTrophies } from "../lib/marks";
import { configured } from "../lib/sb";
import { $, avatar, empty, errorBox, esc } from "../lib/ui";
import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { historySeries } from "../lib/widgets";

const SEGMENT_MS = 1100;
const MEDAL = ["var(--gold)", "var(--silver)", "var(--bronze)"];

function slides(d: SeasonData, admin: boolean): string[] {
  const name = (id: string) => identHtml(d.profiles.get(id));
  const noTable = `<div class="slide">${empty("trophy", "Sin clasificación todavía", "La tabla arranca cuando se procese el primer Gran Premio.")}</div>`;
  const ids = confirmedIds(d);
  const t = d.prode;

  const winner = (i: number, label: string, crown = false) => {
    const r = t[i];
    if (!r) return noTable;
    const p = d.profiles.get(r.user_id);
    const accent = personColour(p, i);
    const already = crownedYear(d.season.year, r.user_id);
    const again = titleYears(r.user_id).length > 0;
    const canCrown = crown && admin && d.season.status === "finalizada" && !already;
    const fx = canCrown ? `<div class="crown-fx" aria-hidden="true">${Array.from({ length: 16 }, (_, n) => `<i style="--i:${n}"></i>`).join("")}</div>` : "";
    const action = canCrown
      ? `<p class="crown-caption">${again ? "Revalidación del título" : "Transferencia de la corona"}</p><button class="btn btn-gold" id="crown-btn" type="button">${again ? "Revalidar el título" : "Coronar oficialmente"}</button>`
      : crown && already
        ? `<p class="phrase">Campeón vigente</p>`
        : "";
    return `<div class="slide${crown ? " crown-slide" : ""}" ${crown ? `data-user="${esc(r.user_id)}" data-year="${d.season.year}" data-again="${again ? "1" : "0"}"` : ""}><div class="kicker">${label}</div>${avatar(p, 144, { cls: "big", ring: accent })}<h2 class="winner-name">${name(r.user_id)}</h2>
      <div class="winner-pts">${r.total_points} pts</div>${p?.tagline ? `<p class="phrase">“${esc(p.tagline)}”</p>` : ""}${fx}${action}</div>`;
  };

  return [
    `<div class="slide"><div class="kicker">${esc(d.season.name)}</div><h1>F1 PRODE</h1><h2 class="gold-text" style="margin-top:12px">Gala de premiación</h2></div>`,
    `<div class="slide"><div class="kicker">${ids.length} participantes</div><h2>Los protagonistas</h2>${
      ids.length
        ? `<div class="people mini">${ids
            .map((id, i) => {
              const person = d.profiles.get(id);
              const colour = personColour(person, i);
              return `<div class="person mini" style="--c:${colour}"><div class="bar"></div><div class="body">${avatar(person, 40, { square: true, ring: colour })}<h3>${name(id)}</h3></div></div>`;
            })
            .join("")}</div>`
        : empty("users", "La grilla se está armando", "Cuando los participantes confirmen sus predicciones, sus fichas aparecen en esta galería.")
    }</div>`,
    `<div class="slide"><div class="kicker">Fecha a fecha</div><h2>La carrera por el título</h2><div id="race-chart" style="margin-top:20px"></div>
      <button class="btn btn-sm" id="play" style="margin-top:12px">Pausar</button></div>`,
    t.length > 3
      ? `<div class="slide"><div class="kicker">Del 4° al ${t.length}°</div><h2>Fuera del podio</h2><div class="rest">${t
          .slice(3)
          .map((r) => `<div><b>${r.position}</b><span>${name(r.user_id)}</span><span style="flex:0">${r.total_points}</span></div>`)
          .join("")}</div><p class="phrase">Último de la parrilla: ${name(t[t.length - 1].user_id)}</p></div>`
      : `<div class="slide"><div class="kicker">Fuera del podio</div><h2>Todos al podio</h2><p class="phrase">Este año no hubo nadie fuera de los tres primeros.</p></div>`,
    winner(2, "Tercer puesto"),
    winner(1, "Subcampeón"),
    winner(0, "Campeón", true),
    t.length
      ? `<div class="slide"><div class="kicker">${esc(d.season.name)}</div><h2>Podio final</h2><div class="final-podium">${t
          .slice(0, 3)
          .map((r, i) => `<div class="h${i + 1}" style="--c:${MEDAL[i]}">${avatar(d.profiles.get(r.user_id), 64, { ring: personColour(d.profiles.get(r.user_id), i) })}<span class="p">${i + 1}</span><span class="n">${name(r.user_id)}</span><span class="muted">${r.total_points} pts</span></div>`)
          .join("")}</div></div>`
      : noTable,
  ];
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
    let list = slides(data, me?.role === "admin");
    let h = historySeries(data, 8);
    let i = 0;
    let frame = 0;
    let playing = true;
    let raf = 0;
    let elapsed = 0;
    let lastTick = 0;
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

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
      $("#stage")!.innerHTML = list[i];
      $("#dots")!.innerHTML = list.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("");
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
          const slide = crown.closest(".crown-slide");
          const userId = slide?.getAttribute("data-user") ?? "";
          const year = Number(slide?.getAttribute("data-year"));
          const person = data.profiles.get(userId);
          const row = data.prode.find((item) => item.user_id === userId);
          crown.disabled = true;
          slide?.classList.add("crowning");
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
            list = slides(data, true);
            const next = list.findIndex((html) => html.includes("crown-slide"));
            show(next < 0 ? 0 : next);
          } catch (error) {
            slide?.classList.remove("crowning");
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
      <a className="btn btn-sm exit" href="index.html">
        Salir
      </a>
      <div className="stage" id="stage" />
      <div className="bar-bottom">
        <button className="btn btn-sm" id="prev">
          Anterior
        </button>
        <div className="dots" id="dots" />
        <button className="btn btn-sm btn-gold" id="next">
          Siguiente
        </button>
      </div>
    </div>
  );
}

const app = document.getElementById("app");
if (app) createRoot(app).render(<GalaApp />);
