import { PROFILE_FIELDS, type Profile } from "./data";
import { icon } from "./icons";
import { configured, must, sb } from "./sb";
import { $, avatar, errorBox, esc } from "./ui";

export type NavKey =
  | "index" | "clasificacion" | "cara-a-cara" | "paddock" | "evolucion" | "noticias" | "resultados" | "protagonistas" | "reglamento" | "historial"
  | "mis-predicciones" | "mi-perfil" | "admin" | "participante";

const DESKTOP: [NavKey, string][] = [
  ["index", "Inicio"],
  ["clasificacion", "Clasificación"],
  ["cara-a-cara", "Cara a cara"],
  ["paddock", "Paddock"],
  ["evolucion", "Evolución"],
  ["noticias", "News"],
  ["resultados", "F1 Real"],
  ["protagonistas", "Protagonistas"],
  ["reglamento", "Reglamento"],
  ["historial", "Historial"],
];
const MOBILE: [NavKey, string, keyof typeof icon][] = [
  ["index", "Inicio", "home"],
  ["clasificacion", "Tabla", "table"],
  ["cara-a-cara", "Cara", "users"],
  ["paddock", "Paddock", "paddock"],
  ["evolucion", "Evolución", "chart"],
  ["mis-predicciones", "Prode", "flag"],
  ["mi-perfil", "Perfil", "user"],
];

export interface PageContext {
  me: Profile | null;
  main: HTMLElement;
}

export async function currentProfile(): Promise<Profile | null> {
  const { data } = await sb.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  return must(await sb.from("profiles").select(PROFILE_FIELDS).eq("id", user.id).maybeSingle()) as Profile | null;
}

export const brand = () => `<a class="brand" href="index.html" aria-label="F1 PRODE, inicio"><span class="brand-mark">F1</span><span class="brand-word">PRODE</span></a>`;

function header(active: NavKey, me: Profile | null): string {
  const nav = DESKTOP.map(([k, l]) => `<a href="${k}.html" ${k === active ? 'aria-current="page"' : ""}>${l}</a>`).join("");
  const user = me
    ? `<button class="user-btn" id="user-btn" aria-haspopup="menu" aria-expanded="false">${avatar(me, 30)}<span>${esc(me.display_name)}</span></button>
       <div class="user-menu" id="user-menu" role="menu">
         <a href="mis-predicciones.html" role="menuitem">Mis predicciones</a>
         <a href="mi-perfil.html" role="menuitem">Mi perfil</a>
         <a href="participante.html?user=${esc(me.id)}" role="menuitem">Mi ficha pública</a>
         ${me.role === "admin" ? `<a href="admin.html" role="menuitem">Panel de administración</a>` : ""}
         <a href="gala.html" role="menuitem">Modo gala</a>
         <hr><button id="logout" role="menuitem">Salir</button>
       </div>`
    : `<a class="btn btn-primary btn-sm" href="login.html?next=${encodeURIComponent(location.pathname.split("/").pop() + location.search)}">Ingresar</a>`;
  return `<header class="site-header"><div class="container inner">${brand()}<nav class="nav-desktop" aria-label="Principal">${nav}</nav><div class="user-area">${user}</div></div></header>`;
}

const footer = () =>
  `<footer class="site-footer"><div class="container inner"><span><b>F1 PRODE</b> · Competición de predicciones</span><a href="noticias.html">F1 PRODE NEWS</a><span>Datos oficiales: OpenF1</span></div></footer>`;

const mobileNav = (active: NavKey) =>
  `<nav class="mobile-nav" aria-label="Navegación">${MOBILE.map(
    ([k, l, i]) => `<a href="${k}.html" ${k === active ? 'aria-current="page"' : ""}>${icon[i]}<span>${l}</span></a>`,
  ).join("")}</nav>`;

export function loginUrl(): string {
  return `login.html?next=${encodeURIComponent((location.pathname.split("/").pop() || "index.html") + location.search)}`;
}

function wireHeader() {
  const btn = $<HTMLButtonElement>("#user-btn");
  const menu = $("#user-menu");
  btn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = !menu?.classList.contains("open");
    menu?.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", () => menu?.classList.remove("open"));
  document.addEventListener("keydown", (e) => e.key === "Escape" && menu?.classList.remove("open"));
  $("#logout")?.addEventListener("click", async () => {
    await sb.auth.signOut();
    location.href = "index.html";
  });
}

function showFatal(e: unknown) {
  const main = $("main.page .container") ?? $("#app");
  if (main) main.insertAdjacentHTML("afterbegin", errorBox(e));
}

/** Arma header, footer y navegación; corre la página y muestra cualquier error en pantalla */
export async function boot(
  active: NavKey,
  page: (ctx: PageContext) => Promise<void>,
  opts: { requireAuth?: boolean; width?: "wide" | "narrow" | "read" } = {},
) {
  const app = $("#app")!;
  window.addEventListener("unhandledrejection", (e) => showFatal(e.reason));
  if (!configured) {
    app.innerHTML = `<main class="page"><div class="container read">${errorBox(new Error("Falta configurar Supabase en assets/config.js."))}</div></main>`;
    return;
  }
  let me: Profile | null = null;
  try {
    me = await currentProfile();
  } catch (e) {
    console.error(e);
  }
  if (opts.requireAuth && !me) {
    location.replace(loginUrl());
    return;
  }
  const width = opts.width === "narrow" ? "narrow" : opts.width === "read" ? "read" : "";
  app.innerHTML = `${header(active, me)}<main class="page" id="main"><div class="container ${width}"><div class="loading">Cargando</div></div></main>${footer()}${mobileNav(active)}`;
  wireHeader();
  sb.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") location.reload();
  });
  const main = $("#main .container")!;
  try {
    await page({ me, main });
  } catch (e) {
    console.error(e);
    main.innerHTML = errorBox(e);
  }
  keepSeason();
}

/** Si entraste con ?temporada=AAAA, los links del sitio siguen en esa temporada. */
function keepSeason() {
  const season = new URLSearchParams(location.search).get("temporada") ?? "";
  if (!/^\d{4}$/.test(season)) return;
  document.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => {
    const href = a.getAttribute("href");
    if (!href || /^(https?:|mailto:|#)/i.test(href)) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin || !url.pathname.endsWith(".html")) return;
    if (!url.searchParams.has("temporada")) url.searchParams.set("temporada", season);
    const file = url.pathname.split("/").pop() ?? href;
    a.setAttribute("href", `${file}${url.search}${url.hash}`);
  });
}
