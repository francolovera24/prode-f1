import { crownYear } from "./marks";
import { sb } from "./sb";
import { esc } from "./ui";

export interface HallChampion {
  year: number;
  champion: string;
  photo_path: string | null;
  focus_x: number;
  focus_y: number;
  zoom: number;
  team_name?: string | null;
  points?: number | null;
  finish_position?: number | null;
}

const FALLBACK: HallChampion[] = [
  { year: 2026, champion: "Ferra", photo_path: null, focus_x: 50, focus_y: 50, zoom: 1 },
  { year: 2025, champion: "Piña", photo_path: null, focus_x: 50, focus_y: 50, zoom: 1 },
  { year: 2024, champion: "Juampi", photo_path: null, focus_x: 50, focus_y: 50, zoom: 1 },
  { year: 2023, champion: "Churri", photo_path: null, focus_x: 50, focus_y: 50, zoom: 1 },
];

export function championPhoto(path: string | null): string | null {
  if (!path) return null;
  return sb.storage.from("champions").getPublicUrl(path).data.publicUrl;
}

export function frameStyle(c: Pick<HallChampion, "focus_x" | "focus_y" | "zoom">): string {
  const x = Number(c.focus_x);
  const y = Number(c.focus_y);
  const z = Number(c.zoom);
  return `--fx:${Number.isFinite(x) ? x : 50}%;--fy:${Number.isFinite(y) ? y : 50}%;--zoom:${Number.isFinite(z) ? z : 1}`;
}

function mapChampion(row: HallChampion): HallChampion {
  return {
    year: Number(row.year),
    champion: row.champion,
    photo_path: row.photo_path,
    focus_x: Number(row.focus_x),
    focus_y: Number(row.focus_y),
    zoom: Number(row.zoom),
    team_name: row.team_name ?? null,
    points: row.points == null ? null : Number(row.points),
    finish_position: row.finish_position == null ? null : Number(row.finish_position),
  };
}

/** null si la tabla todavía no está en la base. */
export async function queryChampions(): Promise<HallChampion[] | null> {
  const full = await sb.from("hall_champions").select("year, champion, photo_path, focus_x, focus_y, zoom, team_name, points, finish_position").order("year", { ascending: false });
  const res = full.error
    ? await sb.from("hall_champions").select("year, champion, photo_path, focus_x, focus_y, zoom").order("year", { ascending: false })
    : full;
  if (res.error) return null;
  return ((res.data ?? []) as HallChampion[]).map(mapChampion);
}

/** Ediciones guardadas, de la más reciente a la más antigua. Si la tabla todavía no existe, usa el salón escrito a mano. */
export async function loadChampions(): Promise<HallChampion[]> {
  const rows = await queryChampions();
  return rows ?? FALLBACK;
}

function slide(c: HallChampion): string {
  const src = championPhoto(c.photo_path);
  const photo = src
    ? `<img src="${esc(src)}" alt="" style="${frameStyle(c)}" draggable="false">`
    : `<span class="fame-letter">${esc(c.champion.slice(0, 1) || "·")}</span>`;
  return `<article class="fame-slide">
    <div class="fame-photo">${photo}</div>
    <div class="fame-caption">
      <span class="eyebrow">Campeón del prode</span>
      <h2 class="fame-name${crownYear() === c.year ? " is-crown" : ""}">${esc(c.champion)}</h2>
      <span class="fame-year">${c.year}</span>
    </div>
  </article>`;
}

const HOLD_MS = 7000;
const EASE = "transform 900ms cubic-bezier(0.22, 1, 0.36, 1)";

/** Carrusel infinito. Cada foto queda 7 segundos; se pausa con el cursor o con un toque. */
export function mountCarousel(host: HTMLElement, items: HallChampion[]): void {
  if (!items.length) {
    host.innerHTML = "";
    return;
  }
  const loop = items.length > 1;
  const slides = loop ? [items[items.length - 1], ...items, items[0]] : items;
  host.innerHTML = `<section class="fame" aria-roledescription="carrusel" aria-label="Campeones del prode">
    <div class="fame-stage">
      <button type="button" class="fame-arrow prev" aria-label="Edición anterior" ${loop ? "" : "disabled"}>‹</button>
      <div class="fame-window">
        <div class="fame-track">${slides.map(slide).join("")}</div>
      </div>
      <button type="button" class="fame-arrow next" aria-label="Edición siguiente" ${loop ? "" : "disabled"}>›</button>
    </div>
    <div class="fame-dots">${items
      .map((c, i) => `<button type="button" class="fame-dot" aria-label="${esc(c.champion)} ${c.year}" aria-current="${i === 0 ? "true" : "false"}"></button>`)
      .join("")}</div>
  </section>`;

  const root = host.querySelector(".fame") as HTMLElement;
  const view = host.querySelector(".fame-window") as HTMLElement;
  const track = host.querySelector(".fame-track") as HTMLElement;
  const slideEls = [...track.querySelectorAll<HTMLElement>(".fame-slide")];
  const dots = [...host.querySelectorAll<HTMLButtonElement>(".fame-dot")];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const last = slideEls.length - 1;
  let index = loop ? 1 : 0;
  let timer = 0;
  let hover = false;
  let touching = false;
  let move = 0;

  const real = () => (loop ? (index <= 0 ? items.length - 1 : index >= items.length + 1 ? 0 : index - 1) : 0);

  const apply = (animate: boolean) => {
    const slide = slideEls[index];
    const x = slide.offsetLeft - (view.clientWidth - slide.offsetWidth) / 2;
    track.style.transition = animate && !reduce ? EASE : "none";
    track.style.transform = `translate3d(${-Math.round(x)}px, 0, 0)`;
    slideEls.forEach((el, i) => el.classList.toggle("is-current", i === index));
    const current = real();
    dots.forEach((dot, i) => dot.setAttribute("aria-current", i === current ? "true" : "false"));
  };

  /** Si quedó en la copia del extremo, salta a la foto real sin animación. */
  const settle = () => {
    if (!loop) return;
    if (index === 0) index = items.length;
    else if (index === last) index = 1;
    else return;
    apply(false);
  };

  const go = (next: number, animate: boolean) => {
    index = Math.max(0, Math.min(last, next));
    const id = ++move;
    apply(animate);
    if (!animate || reduce) {
      settle();
      schedule();
      return;
    }
    window.setTimeout(() => {
      if (id !== move) return;
      if (getComputedStyle(track).transitionDuration === "0s") {
        settle();
        schedule();
      }
    }, 40);
  };

  const unwrap = () => {
    if (!loop) return;
    if (index === 0) index = items.length;
    else if (index === last) index = 1;
  };

  const paused = () => hover || touching || reduce || !loop;

  const schedule = () => {
    window.clearTimeout(timer);
    if (paused()) return;
    timer = window.setTimeout(() => {
      unwrap();
      go(index + 1, true);
    }, HOLD_MS);
  };

  track.addEventListener("transitionend", (event) => {
    if (event.target !== track || event.propertyName !== "transform" || !loop) return;
    settle();
    schedule();
  });

  host.querySelector(".prev")?.addEventListener("click", () => {
    if (!loop) return;
    window.clearTimeout(timer);
    unwrap();
    go(index - 1, true);
  });
  host.querySelector(".next")?.addEventListener("click", () => {
    if (!loop) return;
    window.clearTimeout(timer);
    unwrap();
    go(index + 1, true);
  });
  dots.forEach((dot, i) =>
    dot.addEventListener("click", () => {
      window.clearTimeout(timer);
      go(loop ? i + 1 : 0, true);
    }),
  );

  if (window.matchMedia("(hover: hover)").matches) {
    root.addEventListener("mouseenter", () => {
      hover = true;
      window.clearTimeout(timer);
    });
    root.addEventListener("mouseleave", () => {
      hover = false;
      schedule();
    });
  }
  root.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    touching = true;
    window.clearTimeout(timer);
  });
  const release = (event: PointerEvent) => {
    if (event.pointerType === "mouse") return;
    touching = false;
    schedule();
  };
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);

  go(index, false);
  schedule();
  window.addEventListener("resize", () => go(index, false));
}
