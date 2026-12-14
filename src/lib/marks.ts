import type { Profile, Team } from "./data";
import { icon } from "./icons";
import { AppError, sb } from "./sb";
import { chip, esc } from "./ui";

export const NEUTRAL = "#8A8F98";

const DASHES = ["", "7 4", "2 3", "11 3 2 3", "4 2"];

export interface TitleRecord {
  year: number;
  user_id: string;
  champion: string;
  team_name: string | null;
  points: number | null;
  finish_position: number | null;
}

interface Style {
  accent: string;
  dash: string;
  defending: boolean;
  years: number[];
}

let styles = new Map<string, Style>();
let titles: TitleRecord[] = [];
let ready = false;
let tip: HTMLElement | null = null;

const hex = (c: string | null | undefined) => {
  if (!c) return NEUTRAL;
  const v = c.startsWith("#") ? c : `#${c}`;
  return /^#[0-9A-Fa-f]{6}$/.test(v) ? v.toUpperCase() : NEUTRAL;
};

function mix(color: string, toward: number, amount: number): string {
  const n = parseInt(color.slice(1), 16);
  const channel = (shift: number) => (n >> shift) & 255;
  const blend = (c: number) => Math.max(0, Math.min(255, Math.round(c + (toward - c) * amount)));
  return `#${[blend(channel(16)), blend(channel(8)), blend(channel(0))].map((c) => c.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function variant(base: string, n: number): string {
  if (n <= 0) return base;
  if (n % 2 === 1) return mix(base, 255, Math.min(0.42, 0.22 + (n - 1) * 0.06));
  return mix(base, 0, Math.min(0.4, 0.18 + (n - 2) * 0.05));
}

function teamColourOf(teams: Team[], name: string | null | undefined): string | null {
  if (!name?.trim()) return null;
  const key = name.trim().toLowerCase();
  const team = teams.find((t) => t.name.trim().toLowerCase() === key);
  if (!team) return null;
  const colour = hex(team.colour);
  return colour === NEUTRAL ? null : colour;
}

/** Color de la escudería, con una variante si otra persona eligió la misma. */
export function accentFor(p: Pick<Profile, "favorite_team"> | undefined, teams: Team[], sibling = 0): string {
  const base = teamColourOf(teams, p?.favorite_team);
  return base ? variant(base, sibling) : NEUTRAL;
}

type HallJoin = { champion: string; team_name: string | null; points: number | null; finish_position: number | null };

export async function loadTitles(): Promise<TitleRecord[]> {
  const res = await sb.from("champion_links").select("year, user_id, hall_champions(champion, team_name, points, finish_position)");
  if (res.error) return [];
  return ((res.data ?? []) as { year: number; user_id: string; hall_champions: HallJoin | HallJoin[] | null }[]).map((row) => {
    const hall = Array.isArray(row.hall_champions) ? row.hall_champions[0] : row.hall_champions;
    return {
      year: Number(row.year),
      user_id: row.user_id,
      champion: hall?.champion ?? "",
      team_name: hall?.team_name ?? null,
      points: hall?.points == null ? null : Number(hall.points),
      finish_position: hall?.finish_position == null ? null : Number(hall.finish_position),
    };
  });
}

export function bindIdentities(profiles: Profile[], teams: Team[], rows: TitleRecord[]): void {
  titles = rows;
  const yearsByUser = new Map<string, number[]>();
  for (const row of rows) {
    const list = yearsByUser.get(row.user_id) ?? [];
    if (!list.includes(row.year)) list.push(row.year);
    yearsByUser.set(row.user_id, list);
  }
  for (const list of yearsByUser.values()) list.sort((a, b) => b - a);
  const latest = rows.reduce((max, row) => Math.max(max, row.year), 0);
  const groups = new Map<string, string[]>();
  for (const p of profiles) {
    const key = p.favorite_team?.trim().toLowerCase() ?? "";
    if (!key || !teamColourOf(teams, p.favorite_team)) continue;
    const ids = groups.get(key) ?? [];
    ids.push(p.id);
    groups.set(key, ids);
  }
  for (const ids of groups.values()) ids.sort((a, b) => a.localeCompare(b));
  styles = new Map();
  for (const p of profiles) {
    const key = p.favorite_team?.trim().toLowerCase() ?? "";
    const sibling = key ? Math.max(0, groups.get(key)?.indexOf(p.id) ?? 0) : 0;
    const years = yearsByUser.get(p.id) ?? [];
    styles.set(p.id, {
      accent: accentFor(p, teams, sibling),
      dash: DASHES[sibling % DASHES.length],
      defending: latest > 0 && years.includes(latest),
      years,
    });
  }
  ready = true;
}

export const readyIdentity = () => ready;

export function accentOf(id: string | undefined): string {
  if (!id || !ready) return NEUTRAL;
  return styles.get(id)?.accent ?? NEUTRAL;
}

export function crownYear(): number | null {
  if (!titles.length) return null;
  return titles.reduce((max, row) => Math.max(max, row.year), 0);
}

export function titleYears(userId: string): number[] {
  return styles.get(userId)?.years ?? [];
}

export function isDefending(userId: string): boolean {
  return styles.get(userId)?.defending ?? false;
}

export function crownedYear(year: number, userId: string): boolean {
  return titles.some((row) => row.year === year && row.user_id === userId);
}

export function chartLook(id: string | undefined): { dash?: string; labelColor?: string; suffix: string } {
  const style = id && ready ? styles.get(id) : undefined;
  if (!style) return { suffix: "" };
  const mark = style.years.length > 1 ? ` 🏆×${style.years.length}` : style.years.length === 1 ? " 🏆" : "";
  return {
    dash: style.dash || undefined,
    labelColor: style.defending ? "var(--gold-ink)" : style.accent,
    suffix: mark,
  };
}

function yearPhrase(years: number[]): string {
  const asc = [...years].sort((a, b) => a - b);
  if (asc.length === 1) return `Campeonato ${asc[0]}`;
  if (asc.length === 2) return `Campeonatos ${asc[0]} y ${asc[1]}`;
  return `Campeonatos ${asc.slice(0, -1).join(", ")} y ${asc[asc.length - 1]}`;
}

function rankWord(count: number): string {
  if (count === 1) return "Campeón del F1 Prode";
  if (count === 2) return "Bicampeón del F1 Prode";
  if (count === 3) return "Tricampeón del F1 Prode";
  return `${count} campeonatos del F1 Prode`;
}

function phrase(style: Style): string {
  const base = `${rankWord(style.years.length)} — ${yearPhrase(style.years)}`;
  return style.defending ? `${base}. Campeón vigente` : base;
}

function closeTip(): void {
  tip?.remove();
  tip = null;
  document.querySelectorAll(".trophy.open").forEach((el) => el.classList.remove("open"));
}

function placeTip(host: HTMLElement): void {
  closeTip();
  const text = host.getAttribute("data-tip") ?? "";
  if (!text) return;
  host.classList.add("open");
  const node = document.createElement("div");
  node.className = "trophy-tip";
  node.setAttribute("role", "tooltip");
  node.textContent = text;
  document.body.appendChild(node);
  const rect = host.getBoundingClientRect();
  const width = Math.min(260, window.innerWidth - 16);
  node.style.width = `${width}px`;
  const left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8));
  const below = rect.bottom + 8;
  const above = rect.top - node.offsetHeight - 8;
  node.style.left = `${left}px`;
  node.style.top = `${above > 8 && below + node.offsetHeight > window.innerHeight - 8 ? above : below}px`;
  tip = node;
}

/** Tooltip del trofeo: hover en escritorio y toque en el celular. */
export function wireTrophies(): void {
  if (document.documentElement.dataset.trophies) return;
  document.documentElement.dataset.trophies = "1";
  const hostOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>(".trophy") : null);
  document.addEventListener("pointerover", (event) => {
    if (!matchMedia("(hover: hover)").matches) return;
    const host = hostOf(event.target);
    if (host) placeTip(host);
  });
  document.addEventListener("pointerout", (event) => {
    if (!matchMedia("(hover: hover)").matches) return;
    const host = hostOf(event.target);
    if (!host || host.classList.contains("locked")) return;
    const next = event.relatedTarget;
    if (next instanceof Node && host.contains(next)) return;
    closeTip();
  });
  document.addEventListener("click", (event) => {
    const host = hostOf(event.target);
    if (!host) {
      closeTip();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (host.classList.contains("open") && host.classList.contains("locked")) {
      host.classList.remove("locked");
      closeTip();
      return;
    }
    host.classList.add("locked");
    placeTip(host);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeTip();
  });
  window.addEventListener("scroll", () => closeTip(), true);
}

function trophyMark(style: Style): string {
  const text = phrase(style);
  const count = style.years.length > 1 ? `<i>×${style.years.length}</i>` : "";
  return `<span class="trophy" tabindex="0" role="button" aria-label="${esc(text)}" data-tip="${esc(text)}">${icon.trophy}${count}</span>`;
}

/** Nombre con el color que corresponde y, si hubo títulos, el trofeo. */
export function identHtml(p: Profile | undefined): string {
  const name = p?.display_name?.trim() || "Participante";
  const style = p && ready ? styles.get(p.id) : undefined;
  if (!style) return `<b class="who-name">${esc(name)}</b>`;
  const crown = style.defending ? " is-crown" : "";
  const paint = style.defending ? "" : ` style="color:${esc(style.accent)}"`;
  const badge = style.defending ? `<span class="crown-tag">Vigente</span>` : "";
  const trophy = style.years.length ? trophyMark(style) : "";
  return `<span class="ident${style.defending ? " is-crown" : ""}"><b class="who-name${crown}"${paint}>${esc(name)}</b>${trophy}${badge}</span>`;
}

export function palmaresHtml(userId: string): string {
  const style = ready ? styles.get(userId) : undefined;
  const mine = titles.filter((row) => row.user_id === userId).sort((a, b) => b.year - a.year);
  const chips = [
    mine.length ? chip(mine.length === 1 ? "1 campeonato" : `${mine.length} campeonatos`, "chip-gold") : "",
    mine.length ? chip("Campeón histórico") : "",
    style?.defending ? chip("Campeón vigente", "chip-gold") : "",
  ].join("");
  const cards = mine.length
    ? `<div class="palmares-grid">${mine
        .map((row) => {
          const bits = [row.team_name, row.points == null ? null : `${row.points} pts`, row.finish_position == null ? null : `P${row.finish_position}`].filter(Boolean);
          return `<article class="trophy-card"><span class="trophy-ico">${icon.trophy}</span><b>${row.year}</b>${bits.length ? `<small>${esc(bits.join(" · "))}</small>` : `<small>Campeón del F1 Prode</small>`}</article>`;
        })
        .join("")}</div>`
    : `<p class="muted">Todavía no hay campeonatos en este palmarés.</p>`;
  return `<section class="panel palmares"><div class="panel-head"><div><span class="eyebrow">Vitrina</span><h2>Palmarés</h2></div></div>${chips ? `<div class="palmares-meta">${chips}</div>` : ""}${cards}</section>`;
}

export async function registerCrown(input: {
  year: number;
  userId: string;
  champion: string;
  teamName: string | null;
  points: number | null;
  position: number | null;
}): Promise<"created" | "already"> {
  const existing = await sb.from("champion_links").select("user_id").eq("year", input.year).eq("user_id", input.userId).maybeSingle();
  if (existing.error) throw new AppError(existing.error.message);
  if (existing.data) return "already";

  const hall = await sb.from("hall_champions").select("year, team_name, points").eq("year", input.year).maybeSingle();
  if (hall.error) throw new AppError(hall.error.message);
  if (!hall.data) {
    const inserted = await sb.from("hall_champions").insert({
      year: input.year,
      champion: input.champion.trim().slice(0, 40),
      team_name: input.teamName,
      points: input.points,
      finish_position: input.position,
    }).select("year");
    if (inserted.error) throw new AppError(inserted.error.message);
  } else if (hall.data.points == null && input.points != null) {
    const patched = await sb.from("hall_champions").update({
      team_name: hall.data.team_name ?? input.teamName,
      points: input.points,
      finish_position: input.position,
      updated_at: new Date().toISOString(),
    }).eq("year", input.year);
    if (patched.error) throw new AppError(patched.error.message);
  }

  const link = await sb.from("champion_links").insert({ year: input.year, user_id: input.userId }).select("user_id");
  if (link.error) {
    if (/duplicate|unique/i.test(link.error.message)) return "already";
    throw new AppError(link.error.message);
  }
  return "created";
}
