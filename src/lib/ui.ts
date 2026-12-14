import type { Profile } from "./data";
import { icon } from "./icons";
import { AppError } from "./sb";

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const TZ = "America/Argentina/Buenos_Aires";
const parts = (d: Date) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("es-AR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;

/** dd/mm/aaaa hh:mm, hora de Argentina */
export function fmtDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const p = parts(new Date(iso));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
export function fmtDate(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const p = parts(new Date(iso));
  return `${p.day}/${p.month}/${p.year}`;
}
/** Valor para <input type="datetime-local"> en hora de Argentina */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const p = parts(new Date(iso));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** Lo inverso: "aaaa-mm-ddThh:mm" en hora de Argentina (UTC−3, sin horario de verano) → ISO UTC */
export function fromLocalInput(v: string): string | null {
  return v ? new Date(`${v}:00-03:00`).toISOString() : null;
}

export function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";
}

export function avatar(p: Pick<Profile, "display_name" | "avatar_url" | "chart_color"> | null | undefined, size = 36, opts: { square?: boolean; ring?: string; cls?: string } = {}): string {
  const name = p?.display_name ?? "?";
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px;${opts.ring ? `--ring:${opts.ring};` : ""}${p?.avatar_url ? "" : `background:${esc(p?.chart_color ?? "#1F232C")}33;`}`;
  return `<span class="avatar ${opts.square ? "square" : ""} ${opts.cls ?? ""}" style="${style}">${
    p?.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="" loading="lazy">` : esc(initials(name))
  }</span>`;
}

export const chip = (text: string, kind = "", dot = false) => `<span class="chip ${kind}">${dot ? '<i class="dot"></i>' : ""}${esc(text)}</span>`;

export function empty(ico: keyof typeof icon, title: string, desc: string): string {
  return `<div class="empty"><div class="ico">${icon[ico]}</div><h3>${esc(title)}</h3><p>${esc(desc)}</p></div>`;
}

export function errorBox(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  const details = e instanceof AppError ? e.details : [];
  return `<div class="alert alert-error" role="alert"><b>${esc(message)}</b>${details.length ? `<ul>${details.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}</div>`;
}

export function movement(n: number): string {
  if (n > 0) return `<span class="mv-up" title="Subió ${n}">▲ ${n}</span>`;
  if (n < 0) return `<span class="mv-down" title="Bajó ${-n}">▼ ${-n}</span>`;
  return `<span class="mv-same" title="Sin cambios">—</span>`;
}

/** Checkbox que se dibuja solo. MIT, SelfMadeSystem: https://uiverse.io/SelfMadeSystem/green-bobcat-29 */
export const drawnCheck = `<svg class="drawn-check" viewBox="0 0 64 64" aria-hidden="true"><path class="path" pathLength="575.0541381835938" d="M 0 16 V 56 A 8 8 90 0 0 8 64 H 56 A 8 8 90 0 0 64 56 V 8 A 8 8 90 0 0 56 0 H 8 A 8 8 90 0 0 0 8 V 16 L 32 48 L 64 16 V 8 A 8 8 90 0 0 56 0 H 8 A 8 8 90 0 0 0 8 V 56 A 8 8 90 0 0 8 64 H 56 A 8 8 90 0 0 64 56 V 16"></path></svg>`;

/** Aviso de que la temporada no muestra puntos ni el diario. */
export function sealedBanner(_labels: string[] = []): string {
  return `<div class="alert alert-gold">Los puntos de esta temporada están ocultos, y el diario también. Vuelven cuando el administrador los publique.</div>`;
}

export const pageHead = (eyebrow: string, title: string, subtitle = "", actions = "") =>
  `<div class="page-head"><div><span class="eyebrow">${esc(eyebrow)}</span><h1>${esc(title)}</h1>${subtitle ? `<p class="subtitle">${subtitle}</p>` : ""}</div>${
    actions ? `<div class="actions">${actions}</div>` : ""
  }</div>`;

let toastTimer = 0;
export function toast(text: string, error = false) {
  $(".toast")?.remove();
  const el = document.createElement("div");
  el.className = `toast ${error ? "err" : ""}`;
  el.setAttribute("role", "status");
  el.textContent = text;
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 4200);
}

/** CSV con BOM para que Excel respete los acentos */
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const text = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Cuenta regresiva en vivo (días/horas/minutos/segundos) */
export function countdown(el: HTMLElement, target: Date | null, compact = false) {
  if (!target) {
    el.innerHTML = `<p class="muted">El administrador todavía no definió la fecha de cierre.</p>`;
    return;
  }
  const tick = () => {
    const ms = Math.max(0, target.getTime() - Date.now());
    const s = Math.floor(ms / 1000);
    const vals: [number, string][] = [
      [Math.floor(s / 86400), "Días"],
      [Math.floor((s % 86400) / 3600), "Horas"],
      [Math.floor((s % 3600) / 60), "Min"],
      [s % 60, "Seg"],
    ];
    el.innerHTML = `<div class="countdown ${compact ? "compact" : ""}">${vals
      .map(([v, l]) => `<div><b>${String(v).padStart(2, "0")}</b><span>${l}</span></div>`)
      .join("")}</div>`;
    if (ms <= 0) clearInterval(timer);
  };
  const timer = window.setInterval(tick, 1000);
  tick();
}

export function setBusy(btn: HTMLButtonElement | null, busy: boolean, label?: string) {
  if (!btn) return;
  if (busy) {
    btn.dataset.label ??= btn.innerHTML;
    btn.disabled = true;
    if (label) btn.textContent = label;
  } else {
    btn.disabled = false;
    if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
    delete btn.dataset.label;
  }
}
