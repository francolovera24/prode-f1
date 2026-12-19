import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { clearProfileCache, clearSeasonCache, type Profile } from "../lib/data";
import { icon } from "../lib/icons";
import { accentOf, identHtml, readyIdentity, wireTrophies } from "../lib/marks";
import { configured, sb } from "../lib/sb";
import { chooseTheme, syncTheme, type ThemeChoice } from "../lib/theme";
import { currentProfile, loginUrl, type NavKey } from "../lib/layout";
import { Avatar, ErrorBox, Icon } from "./ui";
import { Html, keepSeason, seasonHref } from "./html";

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
const IN_MORE = new Set<NavKey>(["paddock", "evolucion", "noticias", "resultados", "protagonistas", "reglamento", "historial", "admin"]);
const THEMES: [ThemeChoice, string][] = [
  ["dark", "Modo oscuro"],
  ["light", "Modo claro"],
  ["auto", "Modo automático"],
];

export function Brand() {
  return (
    <a className="brand" href={seasonHref("index.html")} aria-label="F1 PRODE, inicio">
      <span className="brand-mark">F1</span>
      <span className="brand-word">PRODE</span>
    </a>
  );
}

function ThemeMenu({ me }: { me: Profile | null }) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ThemeChoice>(() => (document.documentElement.dataset.theme as ThemeChoice) || "dark");
  useEffect(() => {
    const close = () => setOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <div className="theme-wrap">
      <button
        type="button"
        className="theme-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Apariencia"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span className="moon">
          <Icon name="moon" />
        </span>
        <span className="sun">
          <Icon name="sun" />
        </span>
      </button>
      <div className={`theme-menu ${open ? "open" : ""}`} role="menu" onClick={(e) => e.stopPropagation()}>
        <p>Apariencia</p>
        {THEMES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="menuitemradio"
            aria-checked={choice === id}
            onClick={() => {
              void chooseTheme(id, me);
              setChoice(id);
              setOpen(false);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Header({ active, me }: { active: NavKey; me: Profile | null }) {
  const [userOpen, setUserOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const inGroup = GROUP_NAV.some(([, , key]) => key !== "" && key === active);
  useEffect(() => {
    const close = () => {
      setUserOpen(false);
      setMoreOpen(false);
    };
    document.addEventListener("click", close);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  const [, setTick] = useState(0);
  useEffect(() => {
    const onId = () => setTick((n) => n + 1);
    window.addEventListener("f1-identity", onId);
    return () => window.removeEventListener("f1-identity", onId);
  }, []);
  const name = me && readyIdentity() ? <Html html={identHtml(me)} /> : me?.display_name;
  return (
    <header className="site-header">
      <div className="container inner">
        <Brand />
        <nav className="nav-desktop" aria-label="Principal">
          {DESKTOP.map(([k, l]) => (
            <a key={k} href={seasonHref(`${k}.html`)} aria-current={k === active ? "page" : undefined}>
              {l}
            </a>
          ))}
          <div className="nav-more">
            <button
              type="button"
              className="nav-more-btn"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              aria-current={inGroup ? "page" : undefined}
              onClick={(e) => {
                e.stopPropagation();
                setMoreOpen((v) => !v);
                setUserOpen(false);
              }}
            >
              Más
            </button>
            <div className={`nav-more-menu ${moreOpen ? "open" : ""}`} role="menu" onClick={(e) => e.stopPropagation()}>
              <p>El grupo</p>
              {GROUP_NAV.map(([href, label, key]) => (
                <a key={href} href={seasonHref(href)} role="menuitem" aria-current={key === active ? "page" : undefined}>
                  {label}
                </a>
              ))}
            </div>
          </div>
        </nav>
        <div className="user-area">
          <ThemeMenu me={me} />
          {me ? (
            <>
              <button
                className="user-btn"
                aria-haspopup="menu"
                aria-expanded={userOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  setUserOpen((v) => !v);
                  setMoreOpen(false);
                }}
              >
                <Avatar p={me} size={30} ring={accentOf(me.id)} />
                <span>{name}</span>
              </button>
              <div className={`user-menu ${userOpen ? "open" : ""}`} role="menu">
                <a href={seasonHref("mis-predicciones.html")} role="menuitem">
                  Mis predicciones
                </a>
                <a href={seasonHref("mi-perfil.html")} role="menuitem">
                  Mi perfil
                </a>
                <a href={seasonHref(`participante.html?user=${me.id}`)} role="menuitem">
                  Mi ficha pública
                </a>
                {me.role === "admin" ? (
                  <a href={seasonHref("admin.html")} role="menuitem">
                    Panel de administración
                  </a>
                ) : null}
                <a href={seasonHref("gala.html")} role="menuitem">
                  Modo gala
                </a>
                <hr />
                <button
                  role="menuitem"
                  onClick={async () => {
                    clearSeasonCache();
                    clearProfileCache();
                    await sb.auth.signOut();
                    location.href = "index.html";
                  }}
                >
                  Salir
                </button>
              </div>
            </>
          ) : (
            <a className="btn btn-primary btn-sm" href={seasonHref(`login.html?next=${encodeURIComponent((location.pathname.split("/").pop() || "index.html") + location.search)}`)}>
              Ingresar
            </a>
          )}
        </div>
      </div>
    </header>
  );
}

function MobileNav({ active, me }: { active: NavKey; me: Profile | null }) {
  const [open, setOpen] = useState(false);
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
  return (
    <>
      <nav className="mobile-nav" aria-label="Navegación">
        {MOBILE.map(([k, l, i]) => (
          <a key={k} href={seasonHref(`${k}.html`)} aria-current={k === active ? "page" : undefined}>
            <Icon name={i} />
            <span>{l}</span>
          </a>
        ))}
        <button type="button" className="more-tab" aria-haspopup="dialog" aria-expanded={open} aria-current={IN_MORE.has(active) ? "page" : undefined} onClick={() => setOpen(true)}>
          <Icon name="more" />
          <span>Más</span>
        </button>
      </nav>
      {open ? (
        <div className="more-sheet" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="more-panel" role="dialog" aria-modal="true" aria-labelledby="more-title">
            <header>
              <h2 id="more-title">Más</h2>
              <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>
                Cerrar
              </button>
            </header>
            <section className="more-group">
              <p>Durante la temporada</p>
              <nav>
                {season.map(([href, label, key]) => (
                  <a key={href} href={seasonHref(href)} aria-current={key === active ? "page" : undefined}>
                    {label}
                  </a>
                ))}
              </nav>
            </section>
            <section className="more-group">
              <p>El grupo</p>
              <nav>
                {group.map(([href, label, key]) => (
                  <a key={href} href={seasonHref(href)} aria-current={key === active ? "page" : undefined}>
                    {label}
                  </a>
                ))}
              </nav>
            </section>
            {me?.role === "admin" ? (
              <section className="more-group">
                <p>Panel</p>
                <nav>
                  <a href={seasonHref("admin.html")} aria-current={active === "admin" ? "page" : undefined}>
                    Administración
                  </a>
                </nav>
              </section>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

export function AppShell({
  active,
  me,
  width,
  flush,
  children,
}: {
  active: NavKey;
  me: Profile | null;
  width?: "wide" | "narrow" | "read";
  flush?: boolean;
  children: ReactNode;
}) {
  const cls = width === "narrow" ? "narrow" : width === "read" ? "read" : "";
  useEffect(() => {
    keepSeason();
  });
  return (
    <>
      <Header active={active} me={me} />
      <main className="page" id="main">
        {flush ? children : <div className={`container ${cls}`}>{children}</div>}
      </main>
      <footer className="site-footer">
        <div className="container inner">
          <span>
            <b>F1 PRODE</b> · Competición de predicciones
          </span>
          <a href={seasonHref("noticias.html")}>F1 PRODE NEWS</a>
          <span>Datos oficiales: OpenF1</span>
        </div>
      </footer>
      <MobileNav active={active} me={me} />
    </>
  );
}

export function mount(node: ReactNode) {
  const app = document.getElementById("app");
  if (!app) return;
  createRoot(app).render(node);
}

export function Boot({
  active,
  requireAuth,
  width,
  flush,
  children,
}: {
  active: NavKey;
  requireAuth?: boolean;
  width?: "wide" | "narrow" | "read";
  flush?: boolean;
  children: (me: Profile | null) => ReactNode;
}) {
  const [me, setMe] = useState<Profile | null | undefined>(undefined);
  const [fatal, setFatal] = useState<unknown>(null);

  useEffect(() => {
    const onReject = (e: PromiseRejectionEvent) => setFatal(e.reason);
    window.addEventListener("unhandledrejection", onReject);
    sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") location.reload();
    });
    wireTrophies();
    return () => window.removeEventListener("unhandledrejection", onReject);
  }, []);

  useEffect(() => {
    if (!configured) return;
    void currentProfile()
      .then((profile) => {
        if (requireAuth && !profile) {
          location.replace(loginUrl());
          return;
        }
        syncTheme(profile);
        setMe(profile);
      })
      .catch((e) => {
        console.error(e);
        setMe(null);
      });
  }, [requireAuth]);

  if (!configured) {
    return (
      <main className="page">
        <div className="container read">
          <ErrorBox error={new Error("Falta configurar Supabase en assets/config.js.")} />
        </div>
      </main>
    );
  }
  if (me === undefined) return null;
  return (
    <AppShell active={active} me={me} width={width} flush={flush}>
      {fatal ? <ErrorBox error={fatal} /> : null}
      {children(me)}
    </AppShell>
  );
}

export function useSeasonPage<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    void load()
      .then((value) => {
        if (live) setData(value);
      })
      .catch((e) => {
        console.error(e);
        if (live) setError(e);
      });
    return () => {
      live = false;
    };
  }, []);
  return { data, error };
}
