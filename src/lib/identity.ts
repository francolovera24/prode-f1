import { countryCode, countryNameCode } from "../../supabase/functions/_shared/identity.ts";
import { esc } from "./ui";

export { countryCode, countryNameCode };

const CREST_SLUG: Record<string, string> = {
  mercedes: "mercedes",
  ferrari: "ferrari",
  "red bull racing": "redbullracing",
  mclaren: "mclaren",
  "racing bulls": "racingbulls",
  alpine: "alpine",
  "haas f1 team": "haasf1team",
  haas: "haasf1team",
  audi: "audi",
  williams: "williams",
  "aston martin": "astonmartin",
  cadillac: "cadillac",
};

export function crestUrl(team: string | null | undefined): string | null {
  const slug = CREST_SLUG[(team ?? "").trim().toLowerCase()];
  if (!slug) return null;
  return `https://media.formula1.com/image/upload/c_lfill,w_80/q_auto/v1740000001/common/f1/2026/${slug}/2026${slug}logowhite.webp`;
}

export function flagMark(raw: string | null | undefined, acronym?: string | null): string {
  const cc = countryCode(raw, acronym);
  if (!cc) return "";
  return `<img class="flag" src="https://flagcdn.com/w40/${cc}.png" alt="" width="22" height="15">`;
}

export function placeFlag(country: string | null | undefined): string {
  const cc = countryNameCode(country);
  if (!cc) return "";
  return `<img class="flag" src="https://flagcdn.com/w40/${cc}.png" alt="" width="22" height="15">`;
}

export function crestMark(team: string | null | undefined): string {
  const url = crestUrl(team);
  if (!url) return "";
  return `<img class="crest" src="${esc(url)}" alt="" width="28" height="28">`;
}
