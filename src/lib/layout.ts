import { cachedProfile, clearProfileCache, clearSeasonCache, PROFILE_FIELDS, rememberProfile, type Profile } from "./data";
import { icon } from "./icons";
import { accentOf, identHtml, readyIdentity, wireTrophies } from "./marks";
import { configured, must, sb } from "./sb";
import { chooseTheme, syncTheme, type ThemeChoice } from "./theme";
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
];
const GROUP_NAV: [string, string, NavKey | ""][] = [
  ["protagonistas.html", "Protagonistas", "protagonistas"],
  ["historial.html", "Historial", "historial"],
  ["reglamento.html", "Reglamento", "reglamento"],
  ["gala.html", "Modo gala", ""],
];
const MOBILE: [NavKey, string, keyof typeof icon][] = [
  ["index", "Inicio", "home"],
  ["clasificacion", "Tabla", "table"],
  ["cara-a-cara", "Cara", "users"],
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
  const pull = async () => {
    const me = must(await sb.from("profiles").select(PROFILE_FIELDS).eq("id", user.id).maybeSingle()) as Profile | null;
    if (me) rememberProfile(me);
    return me;
  };
  const saved = cachedProfile(user.id);
  if (saved) {
    void pull();
    return saved;
  }
  return pull();
}

const THEMES: [ThemeChoice, string][] = [
  ["dark", "Modo oscuro"],
  ["light", "Modo claro"],
  ["auto", "Modo automático"],
];

const themeChoices = () =>
  THEMES.map(([id, label]) => `<button type="button" role="menuitemradio" data-theme-choice="${id}" aria-checked="false">${label}</button>`).join("");

const themeButton = () =>
  `<div class="theme-wrap"><button type="button" class="theme-btn" id="theme-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Apariencia"><span class="moon">${icon.moon}</span><span class="sun">${icon.sun}</span></button><div class="theme-menu" id="theme-menu" role="menu"><p>Apariencia</p>${themeChoices()}</div></div>`;

export const brand = () => `<a class="brand" href="index.html" aria-label="F1 PRODE, inicio"><span class="brand-mark">F1</span><span class="brand-word">PRODE</span></a>`;

function header(active: NavKey, me: Profile | null): string {
  const nav = DESKTOP.map(([k, l]) => `<a href="${k}.html" ${k === active ? 'aria-current="page"' : ""}>${l}</a>`).join("");
  const inGroup = GROUP_NAV.some(([, , key]) => key !== "" && key === active);
  const group = `<div class="nav-more"><button type="button" class="nav-more-btn" id="nav-more-btn" aria-haspopup="menu" aria-expanded="false" ${inGroup ? 'aria-current="page"' : ""}>Más</button><div class="nav-more-menu" id="nav-more-menu" role="menu"><p>El grupo</p>${GROUP_NAV.map(([href, label, key]) => `<a href="${href}" role="menuitem" ${key === active ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</div></div>`;
  const user = me
    ? `<button class="user-btn" id="user-btn" aria-haspopup="menu" aria-expanded="false">${avatar(me, 30)}<span id="me-name">${esc(me.display_name)}</span></button>
       <div class="user-menu" id="user-menu" role="menu">
         <a href="mis-predicciones.html" role="menuitem">Mis predicciones</a>
         <a href="mi-perfil.html" role="menuitem">Mi perfil</a>
         <a href="participante.html?user=${esc(me.id)}" role="menuitem">Mi ficha pública</a>
         ${me.role === "admin" ? `<a href="admin.html" role="menuitem">Panel de administración</a>` : ""}
         <a href="gala.html" role="menuitem">Modo gala</a>
         <hr><button id="logout" role="menuitem">Salir</button>
       </div>`
    : `<a class="btn btn-primary btn-sm" href="login.html?next=${encodeURIComponent(location.pathname.split("/").pop() + location.search)}">Ingresar</a>`;
  return `<header class="site-header"><div class="container inner">${brand()}<nav class="nav-desktop" aria-label="Principal">${nav}${group}</nav><div class="user-area">${themeButton()}${user}</div></div></header>`;
}

const footer = () =>
  `<footer class="site-footer"><div class="container inner"><span><b>F1 PRODE</b> · Competición de predicciones</span><a href="noticias.html">F1 PRODE NEWS</a><span>Datos oficiales: OpenF1</span></div></footer>`;

const IN_MORE = new Set<NavKey>(["paddock", "evolucion", "noticias", "resultados", "protagonistas", "reglamento", "historial", "admin"]);

const mobileNav = (active: NavKey) =>
  `<nav class="mobile-nav" aria-label="Navegación">${MOBILE.map(
    ([k, l, i]) => `<a href="${k}.html" ${k === active ? 'aria-current="page"' : ""}>${icon[i]}<span>${l}</span></a>`,
  ).join("")}<button type="button" class="more-tab" id="more-tab" aria-haspopup="dialog" aria-expanded="false" ${IN_MORE.has(active) ? 'aria-current="page"' : ""}>${icon.more}<span>Más</span></button></nav>`;

const moreGroup = (title: string, links: [string, string, NavKey | ""][], active: NavKey) =>
  `<section class="more-group"><p>${title}</p><nav>${links.map(([href, label, key]) => `<a href="${href}" ${key === active ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav></section>`;

const moreSheet = (active: NavKey, me: Profile | null) => {
  const season: [string, string, NavKey | ""][] = [
    ["paddock.html", "Paddock", "paddock"],
    ["evolucion.html", "Evolución", "evolucion"],
    ["noticias.html", "F1 PRODE NEWS", "noticias"],
    ["resultados.html", "F1 Real", "resultados"],
  ];
  const group: [string, string, NavKey | ""][] = [
    ["protagonistas.html", "Protagonistas", "protagonistas"],
    ["historial.html", "Historial", "historial"],
    ["reglamento.html", "Reglamento", "reglamento"],
    ["gala.html", "Modo gala", ""],
  ];
  const admin = me?.role === "admin" ? moreGroup("Panel", [["admin.html", "Administración", "admin"]], active) : "";
  return `<div class="more-sheet" id="more-sheet" hidden><div class="more-panel" role="dialog" aria-modal="true" aria-labelledby="more-title"><header><h2 id="more-title">Más</h2><button type="button" class="btn btn-sm" id="more-close">Cerrar</button></header>${moreGroup("Durante la temporada", season, active)}${moreGroup("El grupo", group, active)}${admin}</div></div>`;
};

export function loginUrl(): string {
  return `login.html?next=${encodeURIComponent((location.pathname.split("/").pop() || "index.html") + location.search)}`;
}

function closeNavMore() {
  $("#nav-more-menu")?.classList.remove("open");
  $<HTMLButtonElement>("#nav-more-btn")?.setAttribute("aria-expanded", "false");
}

function wireHeader() {
  const btn = $<HTMLButtonElement>("#user-btn");
  const menu = $("#user-menu");
  btn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = !menu?.classList.contains("open");
    menu?.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
    $("#theme-menu")?.classList.remove("open");
    $<HTMLButtonElement>("#theme-btn")?.setAttribute("aria-expanded", "false");
    closeNavMore();
  });
  document.addEventListener("click", () => menu?.classList.remove("open"));
  document.addEventListener("keydown", (e) => e.key === "Escape" && menu?.classList.remove("open"));
  $("#logout")?.addEventListener("click", async () => {
    clearSeasonCache();
    clearProfileCache();
    await sb.auth.signOut();
    location.href = "index.html";
  });
}

function wireTheme(me: Profile | null) {
  const mark = () => {
    const choice = document.documentElement.dataset.theme;
    document.querySelectorAll<HTMLButtonElement>("[data-theme-choice]").forEach((btn) => {
      btn.setAttribute("aria-checked", String(btn.dataset.themeChoice === choice));
    });
  };
  mark();
  const menu = $("#theme-menu");
  const btn = $<HTMLButtonElement>("#theme-btn");
  const sheet = $("#more-sheet");
  const more = $<HTMLButtonElement>("#more-tab");
  const closeSheet = () => {
    sheet?.setAttribute("hidden", "");
    more?.setAttribute("aria-expanded", "false");
  };
  btn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = !menu?.classList.contains("open");
    menu?.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
    $("#user-menu")?.classList.remove("open");
    closeNavMore();
  });
  menu?.addEventListener("click", (e) => e.stopPropagation());
  document.querySelectorAll<HTMLButtonElement>("[data-theme-choice]").forEach((choice) => {
    choice.addEventListener("click", () => {
      const next = choice.dataset.themeChoice;
      if (next !== "dark" && next !== "light" && next !== "auto") return;
      void chooseTheme(next, me);
      mark();
      menu?.classList.remove("open");
      btn?.setAttribute("aria-expanded", "false");
    });
  });
  more?.addEventListener("click", () => {
    sheet?.removeAttribute("hidden");
    more.setAttribute("aria-expanded", "true");
  });
  $("#more-close")?.addEventListener("click", closeSheet);
  sheet?.addEventListener("click", (e) => {
    if (e.target === sheet) closeSheet();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    menu?.classList.remove("open");
    btn?.setAttribute("aria-expanded", "false");
    closeNavMore();
    closeSheet();
  });
  document.addEventListener("click", () => {
    menu?.classList.remove("open");
    btn?.setAttribute("aria-expanded", "false");
    closeNavMore();
  });
}

function wireNavMore() {
  const btn = $<HTMLButtonElement>("#nav-more-btn");
  const menu = $("#nav-more-menu");
  if (!btn || !menu) return;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = !menu.classList.contains("open");
    menu.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
    $("#user-menu")?.classList.remove("open");
    $<HTMLButtonElement>("#user-btn")?.setAttribute("aria-expanded", "false");
    $("#theme-menu")?.classList.remove("open");
    $<HTMLButtonElement>("#theme-btn")?.setAttribute("aria-expanded", "false");
  });
  menu.addEventListener("click", (e) => e.stopPropagation());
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
  syncTheme(me);
  const width = opts.width === "narrow" ? "narrow" : opts.width === "read" ? "read" : "";
  app.innerHTML = `${header(active, me)}<main class="page" id="main"><div class="container ${width}"></div></main>${footer()}${mobileNav(active)}${moreSheet(active, me)}`;
  wireHeader();
  wireTheme(me);
  wireNavMore();
  wireTrophies();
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
  paintMe(me);
  keepSeason();
}

function paintMe(me: Profile | null) {
  const slot = $("#me-name");
  if (!slot || !me || !readyIdentity()) return;
  slot.innerHTML = identHtml(me);
  const face = document.querySelector<HTMLElement>("#user-btn .avatar");
  const accent = accentOf(me.id);
  if (face && accent) face.style.setProperty("--ring", accent);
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
