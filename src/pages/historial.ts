import { PROFILE_FIELDS, type Profile, type ProdeRow, type Season } from "../lib/data";
import { loadChampions, mountCarousel } from "../lib/hall";
import { boot } from "../lib/layout";
import { must, sb } from "../lib/sb";
import { $, downloadCsv, esc, pageHead } from "../lib/ui";

const PODIUM = ["var(--gold)", "var(--silver)", "var(--bronze)"];

boot("historial", async ({ main }) => {
  const seasons = must(await sb.from("seasons").select("*").eq("status", "finalizada").order("year", { ascending: false })) as Season[];
  const [rows, profiles, champions] = await Promise.all([
    seasons.length
      ? sb.from("prode_standings").select("season, user_id, position, total_points").in("season", seasons.map((s) => s.year)).order("position")
      : Promise.resolve({ data: [], error: null }),
    seasons.length ? sb.from("profiles").select(PROFILE_FIELDS) : Promise.resolve({ data: [], error: null }),
    loadChampions(),
  ]);
  const standings = must(rows) as (Pick<ProdeRow, "user_id" | "position" | "total_points"> & { season: number })[];
  const people = new Map((must(profiles) as Profile[]).map((p) => [p.id, p]));
  const name = (id: string) => people.get(id)?.display_name ?? "Participante";
  const covered = new Set(standings.map((r) => r.season));
  const csvRows: (string | number)[][] = [
    ...champions.filter((c) => !covered.has(c.year)).map((c) => [c.year, 1, c.champion, ""]),
    ...standings.map((r) => [r.season, r.position, name(r.user_id), r.total_points]),
  ].sort((a, b) => Number(b[0]) - Number(a[0]) || Number(a[1]) - Number(b[1]));

  const cards = seasons
    .map((s) => {
      const list = standings.filter((r) => r.season === s.year);
      return `<div class="panel edition"><span class="eyebrow">${s.year}</span><h2>${esc(s.name)}</h2><p class="muted">${list.length} clasificados</p>${
        list.length
          ? `<div class="podium3">${list
              .slice(0, 3)
              .map((r, i) => `<div style="--c:${PODIUM[i]}"><div class="p">${r.position}º</div><div class="n">${esc(name(r.user_id))}</div><div class="pts">${r.total_points} pts</div></div>`)
              .join("")}</div>`
          : `<p class="muted" style="margin-top:12px">Sin clasificación guardada.</p>`
      }</div>`;
    })
    .join("");

  main.innerHTML = `${pageHead("Salón de la fama", "Historial", "Los campeones de cada edición y el podio de las temporadas cerradas.", `<button class="btn btn-sm" id="csv">Exportar</button>`)}
    <div id="fame-host"></div>
    ${cards ? `<div class="grid-2" style="margin-top:16px">${cards}</div>` : ""}`;

  mountCarousel($("#fame-host")!, champions);
  $("#csv")?.addEventListener("click", () => downloadCsv("f1-prode-historial.csv", [["Temporada", "Posición", "Participante", "Puntos"], ...csvRows]));
});
