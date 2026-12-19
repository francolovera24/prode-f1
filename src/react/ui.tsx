import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { Profile } from "../lib/data";
import { icon } from "../lib/icons";
import { countryCode, countryNameCode, crestUrl } from "../lib/identity";
import { identHtml } from "../lib/marks";
import { AppError } from "../lib/sb";
import { initials } from "../lib/ui";
import { Html } from "./html";

export function Icon({ name }: { name: keyof typeof icon }) {
  return <Html html={icon[name]} />;
}

export function Avatar({
  p,
  size = 36,
  square,
  ring,
  cls,
}: {
  p: Pick<Profile, "display_name" | "avatar_url" | "chart_color"> | null | undefined;
  size?: number;
  square?: boolean;
  ring?: string;
  cls?: string;
}) {
  const name = p?.display_name ?? "?";
  const style: CSSProperties = {
    width: size,
    height: size,
    fontSize: Math.round(size * 0.38),
    ...(ring ? { ["--ring" as string]: ring } : {}),
    ...(p?.avatar_url ? {} : { background: `${p?.chart_color ?? "#1F232C"}33` }),
  };
  return (
    <span className={`avatar ${square ? "square" : ""} ${cls ?? ""}`} style={style}>
      {p?.avatar_url ? <img src={p.avatar_url} alt="" loading="lazy" /> : initials(name)}
    </span>
  );
}

export function Ident({ p }: { p?: Profile }) {
  return <Html html={identHtml(p)} />;
}

export function Chip({ text, kind = "", dot = false }: { text: string; kind?: string; dot?: boolean }) {
  return (
    <span className={`chip ${kind}`}>
      {dot ? <i className="dot" /> : null}
      {text}
    </span>
  );
}

export function Empty({ ico, title, desc }: { ico: keyof typeof icon; title: string; desc: string }) {
  return (
    <div className="empty">
      <div className="ico">
        <Icon name={ico} />
      </div>
      <h3>{title}</h3>
      <p>{desc}</p>
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="empty" role="status" aria-live="polite">
      <h3>{label}</h3>
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  const details = error instanceof AppError ? error.details : [];
  return (
    <div className="alert alert-error" role="alert">
      <b>{message}</b>
      {details.length ? (
        <ul>
          {details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function SealedBanner() {
  return <div className="alert alert-gold">Los puntos de esta temporada están ocultos, y el diario también. Vuelven cuando el administrador los publique.</div>;
}

export function PageHead({ eyebrow, title, subtitle, actions }: { eyebrow: string; title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {subtitle ? <p className="subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </div>
  );
}

export function Movement({ n }: { n: number }) {
  if (n > 0) return <span className="mv-up" title={`Subió ${n}`}>▲ {n}</span>;
  if (n < 0) return <span className="mv-down" title={`Bajó ${-n}`}>▼ {-n}</span>;
  return (
    <span className="mv-same" title="Sin cambios">
      —
    </span>
  );
}

export function Flag({ raw, acronym }: { raw?: string | null; acronym?: string | null }) {
  const cc = countryCode(raw, acronym);
  if (!cc) return null;
  return <img className="flag" src={`https://flagcdn.com/w40/${cc}.png`} alt="" width={22} height={15} />;
}

export function PlaceFlag({ country }: { country?: string | null }) {
  const cc = countryNameCode(country);
  if (!cc) return null;
  return <img className="flag" src={`https://flagcdn.com/w40/${cc}.png`} alt="" width={22} height={15} />;
}

export function Crest({ team }: { team?: string | null }) {
  const url = crestUrl(team);
  if (!url) return null;
  return <img className="crest" src={url} alt="" width={28} height={28} />;
}

export function Countdown({ target, compact = false }: { target: Date | null; compact?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [target]);
  if (!target) return <p className="muted">El administrador todavía no definió la fecha de cierre.</p>;
  const ms = Math.max(0, target.getTime() - now);
  const s = Math.floor(ms / 1000);
  const vals: [number, string][] = [
    [Math.floor(s / 86400), "Días"],
    [Math.floor((s % 86400) / 3600), "Horas"],
    [Math.floor((s % 3600) / 60), "Min"],
    [s % 60, "Seg"],
  ];
  return (
    <div className={`countdown ${compact ? "compact" : ""}`}>
      {vals.map(([v, l]) => (
        <div key={l}>
          <b>{String(v).padStart(2, "0")}</b>
          <span>{l}</span>
        </div>
      ))}
    </div>
  );
}

export function DrawnCheck() {
  return (
    <svg className="drawn-check" viewBox="0 0 64 64" aria-hidden="true">
      <path
        className="path"
        pathLength={575.0541381835938}
        d="M 0 16 V 56 A 8 8 90 0 0 8 64 H 56 A 8 8 90 0 0 64 56 V 8 A 8 8 90 0 0 56 0 H 8 A 8 8 90 0 0 0 8 V 16 L 32 48 L 64 16 V 8 A 8 8 90 0 0 56 0 H 8 A 8 8 90 0 0 0 8 V 56 A 8 8 90 0 0 8 64 H 56 A 8 8 90 0 0 64 56 V 16"
      />
    </svg>
  );
}
