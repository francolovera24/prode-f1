import { useEffect, useRef } from "react";
import { getSeason, PROFILE_FIELDS, type Profile, type ProdeRow, type Season, type Team } from "../lib/data";
import { loadChampions, mountCarousel } from "../lib/hall";
import { bindIdentities, loadTitles } from "../lib/marks";
import { must, sb } from "../lib/sb";
import { downloadCsv } from "../lib/ui";
import { notifyIdentity } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { ErrorBox, Ident, Loading, PageHead, SealedBanner } from "../react/ui";

const PODIUM = ["var(--gold)", "var(--silver)", "var(--bronze)"];

function HistorialPage() {
  const host = useRef<HTMLDivElement>(null);
  const { data, error } = useSeasonPage(async () => {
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
    const squads = season ? ((must(await sb.from("teams").select("name, colour, active").eq("season", season.year)) as Team[]).filter((t) => t.active)) : [];
    bindIdentities([...people.values()], squads, await loadTitles());
    notifyIdentity();
    return { seasons, standings, people, champions };
  });
  useEffect(() => {
    if (host.current && data) mountCarousel(host.current, data.champions);
  }, [data]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading label="Cargando el historial…" />;
  const { seasons, standings, people, champions } = data;
  const name = (id: string) => people.get(id)?.display_name ?? "Participante";
  const covered = new Set(standings.map((r) => r.season));
  const concealed = new Set(seasons.filter((s) => s.conceal_finale).map((s) => s.year));
  const csvRows: (string | number)[][] = [
    ...champions.filter((c) => !covered.has(c.year)).map((c) => [c.year, 1, c.champion, ""]),
    ...standings.filter((r) => !concealed.has(r.season)).map((r) => [r.season, r.position, name(r.user_id), r.total_points]),
  ].sort((a, b) => Number(b[0]) - Number(a[0]) || Number(a[1]) - Number(b[1]));
  return (
    <>
      <PageHead
        eyebrow="Salón de la fama"
        title="Historial"
        subtitle="Los campeones de cada edición y el podio de las temporadas cerradas."
        actions={
          <button className="btn btn-sm" type="button" onClick={() => downloadCsv("f1-prode-historial.csv", [["Temporada", "Posición", "Participante", "Puntos"], ...csvRows])}>
            Exportar
          </button>
        }
      />
      {concealed.size ? <SealedBanner /> : null}
      <div ref={host} />
      {seasons.length ? (
        <div className="grid-2" style={{ marginTop: 16 }}>
          {seasons.map((s) => {
            const list = standings.filter((r) => r.season === s.year);
            const locked = s.conceal_finale === true;
            return (
              <div key={s.year} className="panel edition">
                <span className="eyebrow">{s.year}</span>
                <h2>{s.name}</h2>
                <p className="muted">{locked ? "Puntos ocultos" : `${list.length} clasificados`}</p>
                {locked ? (
                  <p className="muted" style={{ marginTop: 12 }}>
                    El podio de esta edición sigue bajo llave.
                  </p>
                ) : list.length ? (
                  <div className="podium3">
                    {list.slice(0, 3).map((r, i) => (
                      <div key={r.user_id} style={{ ["--c" as string]: PODIUM[i] }}>
                        <div className="p">{r.position}º</div>
                        <div className="n">
                          <Ident p={people.get(r.user_id)} />
                        </div>
                        <div className="pts">{r.total_points} pts</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted" style={{ marginTop: 12 }}>
                    Sin clasificación guardada.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </>
  );
}

mount(
  <Boot active="historial">
    {() => <HistorialPage />}
  </Boot>,
);
