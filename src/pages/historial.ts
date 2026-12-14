import { getSeason, PROFILE_FIELDS, type Profile, type ProdeRow, type Season, type Team } from "../lib/data";
import { loadChampions, mountCarousel } from "../lib/hall";
import { boot } from "../lib/layout";
import { bindIdentities, identHtml, loadTitles } from "../lib/marks";
import { must, sb } from "../lib/sb";
import { $, downloadCsv, esc, pageHead, sealedBanner } from "../lib/ui";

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
  const season = await getSeason();
  const squads = season
    ? ((must(await sb.from("teams").select("name, colour, active").eq("season", season.year)) as Team[]).filter((t) => t.active))
    : [];
  bindIdentities([...people.values()], squads, await loadTitles());
  const name = (id: string) => people.get(id)?.display_name ?? "Participante";
  const covered = new Set(standings.map((r) => r.season));
  const concealed = new Set(seasons.filter((s) => s.conceal_finale).map((s) => s.year));
  const csvRows: (string | number)[][] = [
    ...champions.filter((c) => !covered.has(c.year)).map((c) => [c.year, 1, c.champion, ""]),
    ...standings.filter((r) => !concealed.has(r.season)).map((r) => [r.season, r.position, name(r.user_id), r.total_points]),
  ].sort((a, b) => Number(b[0]) - Number(a[0]) || Number(a[1]) - Number(b[1]));

  const cards = seasons
    .map((s) => {
      const list = standings.filter((r) => r.season === s.year);
      const locked = s.conceal_finale === true;
      return `<div class="panel edition"><span class="eyebrow">${s.year}</span><h2>${esc(s.name)}</h2><p class="muted">${locked ? "Puntos ocultos" : `${list.length} clasificados`}</p>${
        locked
          ? `<p class="muted" style="margin-top:12px">El podio de esta edición sigue bajo llave.</p>`
          : list.length
            ? `<div class="podium3">${list
                .slice(0, 3)
                .map((r, i) => `<div style="--c:${PODIUM[i]}"><div class="p">${r.position}º</div><div class="n">${identHtml(people.get(r.user_id))}</div><div class="pts">${r.total_points} pts</div></div>`)
                .join("")}</div>`
            : `<p class="muted" style="margin-top:12px">Sin clasificación guardada.</p>`
      }</div>`;
    })
    .join("");

  main.innerHTML = `${pageHead("Salón de la fama", "Historial", "Los campeones de cada edición y el podio de las temporadas cerradas.", `<button class="btn btn-sm" id="csv">Exportar</button>`)}
    ${concealed.size ? sealedBanner() : ""}
    <div id="fame-host"></div>
    ${cards ? `<div class="grid-2" style="margin-top:16px">${cards}</div>` : ""}`;

  mountCarousel($("#fame-host")!, champions);
  $("#csv")?.addEventListener("click", () => downloadCsv("f1-prode-historial.csv", [["Temporada", "Posición", "Participante", "Puntos"], ...csvRows]));
});
