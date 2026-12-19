import type { CSSProperties, ReactNode } from "react";

/** Pinta HTML ya armado por los helpers viejos, para no cambiar el marcado ni los trofeos. */
export function Html({ html, as: Tag = "span", className }: { html: string; as?: "span" | "div"; className?: string }) {
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function cssVars(vars: Record<string, string | number | undefined>): CSSProperties {
  return vars as CSSProperties;
}

export function seasonHref(path: string): string {
  const season = new URLSearchParams(location.search).get("temporada") ?? "";
  if (!/^\d{4}$/.test(season)) return path;
  const url = new URL(path, location.href);
  if (url.origin !== location.origin) return path;
  if (!url.searchParams.has("temporada")) url.searchParams.set("temporada", season);
  const file = url.pathname.split("/").pop() ?? path;
  return `${file}${url.search}${url.hash}`;
}

export function SiteLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a href={seasonHref(href)} className={className}>
      {children}
    </a>
  );
}

/** Si entraste con ?temporada=AAAA, los links del sitio siguen en esa temporada. */
export function keepSeason() {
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

export function notifyIdentity() {
  window.dispatchEvent(new Event("f1-identity"));
}
