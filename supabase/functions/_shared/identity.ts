/** Nacionalidad cuando OpenF1 deja country_code vacío. Clave: sigla del piloto. */
const NATIONALITY: Record<string, string> = {
  NOR: "gb",
  VER: "nl",
  BOR: "br",
  HAD: "fr",
  GAS: "fr",
  PER: "mx",
  ANT: "it",
  ALO: "es",
  LEC: "mc",
  STR: "ca",
  ALB: "th",
  HUL: "de",
  LAW: "nz",
  LIN: "gb",
  COL: "ar",
  HAM: "gb",
  CAM: "br",
  SAI: "es",
  RUS: "gb",
  BOT: "fi",
  PIA: "au",
  BEA: "gb",
};

const ISO3: Record<string, string> = {
  arg: "ar", aus: "au", aut: "at", bel: "be", bra: "br", can: "ca", che: "ch", chn: "cn",
  deu: "de", dnk: "dk", esp: "es", fin: "fi", fra: "fr", gbr: "gb", ger: "de", ita: "it",
  jpn: "jp", mco: "mc", mex: "mx", mon: "mc", ned: "nl", nld: "nl", nzl: "nz", pol: "pl",
  sui: "ch", tha: "th", usa: "us",
};

/** Países como los publica OpenF1 en el calendario. */
const COUNTRY_NAME: Record<string, string> = {
  argentina: "ar",
  australia: "au",
  austria: "at",
  azerbaijan: "az",
  bahrain: "bh",
  belgium: "be",
  brazil: "br",
  canada: "ca",
  china: "cn",
  "czech republic": "cz",
  czechia: "cz",
  france: "fr",
  germany: "de",
  "great britain": "gb",
  hungary: "hu",
  india: "in",
  indonesia: "id",
  italy: "it",
  japan: "jp",
  malaysia: "my",
  mexico: "mx",
  monaco: "mc",
  morocco: "ma",
  netherlands: "nl",
  "the netherlands": "nl",
  portugal: "pt",
  qatar: "qa",
  "saudi arabia": "sa",
  singapore: "sg",
  "south africa": "za",
  "south korea": "kr",
  korea: "kr",
  spain: "es",
  thailand: "th",
  turkey: "tr",
  türkiye: "tr",
  "united arab emirates": "ae",
  uae: "ae",
  "united kingdom": "gb",
  uk: "gb",
  "united states": "us",
  "united states of america": "us",
  usa: "us",
  vietnam: "vn",
};

/** Código ISO de 2 letras a partir del nombre de un país, o null si no se conoce. */
export function countryNameCode(name: string | null | undefined): string | null {
  const key = (name ?? "").trim().toLowerCase();
  if (!key) return null;
  return COUNTRY_NAME[key] ?? countryCode(key);
}

/** Código ISO de 2 letras, o null si no se conoce. */
export function countryCode(raw: string | null | undefined, acronym?: string | null): string | null {
  const code = (raw ?? "").trim().toLowerCase();
  if (/^[a-z]{2}$/.test(code)) return code;
  if (ISO3[code]) return ISO3[code];
  const byName = acronym ? NATIONALITY[acronym.trim().toUpperCase()] : undefined;
  return byName ?? null;
}
