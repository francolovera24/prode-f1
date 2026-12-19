import { confirmedIds, driverLabel, getSeason, isOpen, loadPaddock, loadSeason, personColour, teamColour, validRaces, type Profile, type SeasonData } from "../lib/data";
import { crestMark, flagMark } from "../lib/identity";
import { identHtml } from "../lib/marks";
import { icon } from "../lib/icons";
import { buildPaddock, heatColor, mostDivisive, spotlight, type AgainstCall, type EntityConsensus, type Gap, type GroupCall, type PadCategory, type PadField, type RealityRow } from "../lib/paddock";
import { $, avatar, chip, empty, esc, pageHead } from "../lib/ui";
import { DomPage } from "../react/dom-page";
import { Boot, mount } from "../react/layout";

type Kind = "all" | PadField;

const HELP: Record<string, string> = {
  champion: "Es el porcentaje de participantes confirmados que lo dejaron en el puesto 1.",
  podium: "Es el porcentaje que lo ubicó entre los tres primeros.",
  x2: "Es el porcentaje que le asignó el multiplicador X2. Cada persona elige uno solo por categoría.",
  consensus: "Es el porcentaje del grupo que coincide en el puesto más elegido. Si nadie repitió el mismo puesto, no hay mayoría.",
  heat: "Cada celda muestra qué parte del grupo pronosticó ese puesto. Al tocarla ves la cantidad, el porcentaje y los nombres.",
  divisive: "Es el desvío entre los puestos que eligió el grupo. Cuanto más alto, más repartidas quedaron las posiciones.",
  collective: "Esta clasificación es el promedio de las predicciones. No es el campeonato real de Fórmula 1.",
  risk: "Para cada piloto y cada constructor se toma el promedio de los demás, sin contar a la persona medida. La diferencia de puestos se divide por la cantidad de puestos menos uno: ir del primero al último vale 1. La diferencia de victorias se divide por las carreras del calendario: errarlas todas vale 1. En cada fila se promedian esas dos distancias, y el índice es el promedio de todas las filas, de 0 a 100. Un número alto es una predicción más distinta. No modifica los puntos del prode.",
  reality: "Compara la predicción colectiva con la clasificación real. Si la temporada no está cerrada, el resultado es provisorio y cambia después de cada Gran Premio.",
};

async function page(main: HTMLElement) {
  const season = await getSeason();
  const head = pageHead("El Paddock", "Consenso y predicciones", "Qué eligió el grupo, dónde coinciden y quién se animó a ir por otro lado.");
  if (!season) {
    main.innerHTML = head + empty("paddock", "Todavía no hay temporada activa", "Cuando haya una temporada publicada, el consenso del grupo va a aparecer acá.");
    return;
  }
  const d = await loadSeason(season);
  if (isOpen(d)) {
    main.innerHTML = head + `<section class="panel"><div class="lock-card">${icon.lock}<p>El Paddock se publica cuando cierran las inscripciones.</p><p class="dim">Hasta ese momento no se muestran tendencias, porcentajes ni predicciones.</p></div></section>`;
    return;
  }

  const confirmed = confirmedIds(d);
  if (!confirmed.length) {
    main.innerHTML = head + empty("users", "Todavía no hay participantes confirmados", "Cuando un administrador confirme inscripciones, el consenso se calcula con esas predicciones.");
    return;
  }

  const allowed = new Set(confirmed);
  const raw = await loadPaddock(season.year);
  const seen = new Set<string>();
  const ballots: { userId: string; drivers: NonNullable<(typeof raw)[number]["drivers"]>; teams: NonNullable<(typeof raw)[number]["teams"]> }[] = [];
  for (const row of raw) {
    if (!allowed.has(row.user_id) || seen.has(row.user_id)) continue;
    seen.add(row.user_id);
    ballots.push({ userId: row.user_id, drivers: row.drivers ?? { order: [] }, teams: row.teams ?? { order: [] } });
  }
  if (!ballots.length) {
    main.innerHTML = head + empty("lock", "Las predicciones todavía no están publicadas", "Cuando cierre la temporada y haya inscripciones confirmadas, el consenso va a aparecer acá.");
    return;
  }

  const board = buildPaddock({
    ballots,
    participantCount: confirmed.length,
    driverIds: d.drivers.map((x) => String(x.driver_number)),
    teamIds: d.teams.map((t) => t.name),
    raceCount: validRaces(d.races).length,
    actuals: {
      drivers: actualMap(d, "driver"),
      teams: actualMap(d, "team"),
    },
  });

  const people = new Map(confirmed.map((id, i) => {
    const profile = d.profiles.get(id);
    return [id, { id, name: profile?.display_name?.trim() || "Participante", profile, color: safeColor(personColour(profile, i)) }] as const;
  }));
  const params = new URLSearchParams(location.search);
  let tab: PadCategory = params.get("tab") === "team" ? "teams" : "drivers";
  let person = people.has(params.get("quien") ?? "") ? params.get("quien")! : "";
  let driver = board.drivers.some((r) => r.ref === params.get("piloto")) ? params.get("piloto")! : "";
  let team = board.teams.some((r) => r.ref === params.get("equipo")) ? params.get("equipo")! : "";
  let kind: Kind = params.get("tipo") === "position" || params.get("tipo") === "wins" || params.get("tipo") === "x2" ? params.get("tipo") as Kind : "all";
  let help: string | null = null;
  let heat: string | null = null;

  main.innerHTML = `${head}<div id="stage"></div>`;
  const stage = $("#stage")!;

  const paint = () => {
    openHelp = help;
    const y = window.scrollY;
    const entity = tab === "drivers" ? driver : team;
    stage.innerHTML = `<div class="pad">${notes()}${filters()}${insights()}${helpLine("champion", "podium", "x2", "consensus")}${collective(entity)}${distribution(entity)}${outliers(entity)}${ranking()}${reality(entity)}</div>`;
    window.scrollTo(0, y);
  };

  stage.addEventListener("change", (ev) => {
    const t = ev.target;
    if (!(t instanceof HTMLSelectElement)) return;
    if (t.id === "pad-person") person = people.has(t.value) ? t.value : "";
    if (t.id === "pad-driver") {
      driver = board.drivers.some((r) => r.ref === t.value) ? t.value : "";
      if (driver) {
        team = "";
        tab = "drivers";
      }
    }
    if (t.id === "pad-team") {
      team = board.teams.some((r) => r.ref === t.value) ? t.value : "";
      if (team) {
        driver = "";
        tab = "teams";
      }
    }
    if (t.id === "pad-kind") kind = t.value === "position" || t.value === "wins" || t.value === "x2" ? t.value : "all";
    heat = null;
    remember();
    paint();
  });
  stage.addEventListener("click", (ev) => {
    const target = ev.target;
    if (!(target instanceof Element)) return;
    const tabBtn = target.closest<HTMLButtonElement>("[data-tab]");
    if (tabBtn) {
      tab = tabBtn.dataset.tab === "teams" ? "teams" : "drivers";
      heat = null;
      remember();
      paint();
      return;
    }
    const info = target.closest<HTMLButtonElement>("[data-help]");
    if (info?.dataset.help) {
      help = help === info.dataset.help ? null : info.dataset.help;
      paint();
      return;
    }
    const cell = target.closest<HTMLButtonElement>("[data-heat]");
    if (cell?.dataset.heat) {
      heat = heat === cell.dataset.heat ? null : cell.dataset.heat;
      paint();
    }
  });
  paint();

  function remember() {
    const next = new URLSearchParams();
    const seasonKey = new URLSearchParams(location.search).get("temporada");
    if (seasonKey) next.set("temporada", seasonKey);
    if (tab === "teams") next.set("tab", "team");
    if (person) next.set("quien", person);
    if (driver) next.set("piloto", driver);
    if (team) next.set("equipo", team);
    if (kind !== "all") next.set("tipo", kind);
    const q = next.toString();
    history.replaceState(null, "", `${location.pathname}${q ? `?${q}` : ""}`);
  }

  function notes(): string {
    const bits = ["Predicción colectiva del grupo. No es la clasificación real de Fórmula 1, y no modifica los puntos del prode."];
    if (board.ballots === 1) bits.push("Hay un solo participante confirmado: el consenso es su predicción.");
    if (board.missing > 0) bits.push(`Los porcentajes se calculan sobre ${board.n} participantes habilitados. ${board.missing === 1 ? "Falta la predicción de 1." : `Faltan las predicciones de ${board.missing}.`}`);
    return `<p class="dim pad-lead">${bits.join(" ")}</p>`;
  }

  function filters(): string {
    const personOpts = [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "es")).map((p) => `<option value="${esc(p.id)}" ${p.id === person ? "selected" : ""}>${esc(p.name)}</option>`).join("");
    const driverOpts = [...board.drivers].sort((a, b) => entityName(a.ref, "drivers").localeCompare(entityName(b.ref, "drivers"), "es")).map((r) => `<option value="${esc(r.ref)}" ${r.ref === driver ? "selected" : ""}>${esc(entityName(r.ref, "drivers"))}</option>`).join("");
    const teamOpts = [...board.teams].sort((a, b) => a.ref.localeCompare(b.ref, "es")).map((r) => `<option value="${esc(r.ref)}" ${r.ref === team ? "selected" : ""}>${esc(r.ref)}</option>`).join("");
    return `<div class="pad-filters">
      <label class="field"><span>Participante</span><select id="pad-person"><option value="">Todos</option>${personOpts}</select></label>
      <label class="field"><span>Piloto</span><select id="pad-driver"><option value="">Todos</option>${driverOpts}</select></label>
      <label class="field"><span>Constructor</span><select id="pad-team"><option value="">Todos</option>${teamOpts}</select></label>
      <label class="field"><span>Tipo</span><select id="pad-kind">
        <option value="all" ${kind === "all" ? "selected" : ""}>Todo</option>
        <option value="position" ${kind === "position" ? "selected" : ""}>Posiciones</option>
        <option value="wins" ${kind === "wins" ? "selected" : ""}>Victorias</option>
        <option value="x2" ${kind === "x2" ? "selected" : ""}>Multiplicador X2</option>
      </select></label>
    </div>`;
  }

  function insights(): string {
    return `<div class="pad-grid pad-grid-4">${championCard()}${podiumCard()}${x2Card()}${consensusCard()}</div>`;
  }

  function championCard(): string {
    const best = leaders(board.drivers, (r) => r.championPct);
    const body = !best.length || best[0].championPct <= 0
      ? "Nadie concentró los votos de campeón."
      : best.length === 1
        ? `El ${pct(best[0].championPct)} de los participantes pronosticó a ${esc(entityName(best[0].ref, "drivers"))} como campeón.`
        : `${best.map((r) => esc(entityName(r.ref, "drivers"))).join(" y ")} empatan como campeones, con el ${pct(best[0].championPct)}.`;
    return card("Campeón más elegido", "champion", body, best[0] ? pct(best[0].championPct) : "—");
  }

  function podiumCard(): string {
    const best = leaders(board.teams, (r) => r.podiumPct);
    const body = !best.length || best[0].podiumPct <= 0
      ? "Ningún constructor fue ubicado en el top 3."
      : best.length === 1
        ? `El ${pct(best[0].podiumPct)} ubicó a ${esc(best[0].ref)} dentro del top 3.`
        : `${best.map((r) => esc(r.ref)).join(" y ")} empatan en el top 3, con el ${pct(best[0].podiumPct)}.`;
    return card("Constructor en el top 3", "podium", body, best[0] ? pct(best[0].podiumPct) : "—");
  }

  function x2Card(): string {
    const pool = [...board.drivers.map((r) => ({ row: r, category: "drivers" as const })), ...board.teams.map((r) => ({ row: r, category: "teams" as const }))];
    const top = Math.max(0, ...pool.map((x) => x.row.x2Pct));
    const best = pool.filter((x) => x.row.x2Pct === top && top > 0);
    const body = !best.length
      ? "Nadie asignó el multiplicador X2."
      : best.length === 1
        ? `${esc(entityName(best[0].row.ref, best[0].category))} es ${best[0].category === "teams" ? "el constructor" : "el piloto"} más elegido para el X2.`
        : `Empate en el X2 entre ${best.map((x) => esc(entityName(x.row.ref, x.category))).join(", ")}.`;
    return card("X2 más elegido", "x2", body, best[0] ? pct(best[0].row.x2Pct) : "—");
  }

  function consensusCard(): string {
    const row = [...board.drivers].sort((a, b) => b.consensusPct - a.consensusPct || (a.avgPos ?? 99) - (b.avgPos ?? 99))[0];
    const body = !row ? "Sin datos." : row.posSplit
      ? "En los pilotos no hay un puesto repetido con claridad."
      : `El puesto de ${esc(entityName(row.ref, "drivers"))} es de los que más coinciden: ${pct(row.consensusPct)} lo dejó en ${modeText(row.modePos, false, "pos")}.`;
    return card("Mayor coincidencia", "consensus", body, row ? pct(row.consensusPct) : "—");
  }

  function collective(entity: string): string {
    const rows = rowsOf(tab).filter((r) => !entity || r.ref === entity);
    const noun = tab === "drivers" ? "Pilotos" : "Constructores";
    const cards = rows.map((r) => `<article class="pad-mini">
      <div class="pad-mini-top">${entityMark(r.ref, tab)}</div>
      <dl>
        <div><dt>Pos. media</dt><dd>${dec(r.avgPos)}</dd></div>
        <div><dt>Más elegida</dt><dd>${modeText(r.modePos, r.posSplit, "pos")}</dd></div>
        <div><dt>Vict. media</dt><dd>${dec(r.avgWins)}</dd></div>
        <div><dt>Vict. más elegida</dt><dd>${modeText(r.modeWins, r.winsSplit, "wins")}</dd></div>
        <div><dt>Campeón</dt><dd>${pct(r.championPct)}</dd></div>
        <div><dt>Podio</dt><dd>${pct(r.podiumPct)}</dd></div>
        <div><dt>X2</dt><dd>${pct(r.x2Pct)}</dd></div>
        <div><dt>Consenso</dt><dd>${pct(r.consensusPct)}</dd></div>
      </dl>
    </article>`).join("");
    const body = rows.map((r) => `<tr>
      <td>${entityMark(r.ref, tab)}</td>
      <td class="c">${dec(r.avgPos)}</td>
      <td class="c">${modeText(r.modePos, r.posSplit, "pos")}</td>
      <td class="c">${dec(r.avgWins)}</td>
      <td class="c">${modeText(r.modeWins, r.winsSplit, "wins")}</td>
      <td class="c">${pct(r.championPct)}</td>
      <td class="c">${pct(r.podiumPct)}</td>
      <td class="c">${pct(r.x2Pct)}</td>
      <td class="c">${pct(r.consensusPct)}</td>
    </tr>`).join("");
    return `<section class="panel">
      <div class="pad-head"><div><span class="eyebrow">Predicción colectiva</span><h2>${noun}</h2></div>${tabs()}</div>
      <p class="dim pad-note">Ordenada por el puesto promedio del grupo. ${infoBtn("collective")}</p>
      ${helpLine("collective")}
      ${rows.length ? `<div class="pad-mobi">${cards}</div><div class="table-wrap pad-desk"><table class="data pad-table"><thead><tr>
        <th>${tab === "drivers" ? "Piloto" : "Constructor"}</th><th>Pos. media</th><th>Más elegida</th><th>Vict. media</th><th>Vict. más elegida</th><th>Campeón</th><th>Podio</th><th>X2</th><th>Consenso</th>
      </tr></thead><tbody>${body}</tbody></table></div>` : empty("flag", "Sin filas para este filtro", "Probá con otro piloto, constructor o pestaña.")}
    </section>`;
  }

  function distribution(entity: string): string {
    if (kind === "wins") return winsBars(entity);
    if (kind === "x2") return x2Bars(entity);
    return `${heatmap(entity)}${kind === "all" ? x2Bars(entity) : ""}`;
  }

  function heatmap(entity: string): string {
    const rows = rowsOf(tab).filter((r) => !entity || r.ref === entity);
    const positions = rows[0]?.cells.map((c) => c.position) ?? [];
    const selected = heat ? rows.flatMap((r) => r.cells.filter((c) => `${tab}|${r.ref}|${c.position}` === heat).map((c) => ({ row: r, cell: c })))[0] : undefined;
    const headCells = positions.map((p) => `<th>P${p}</th>`).join("");
    const body = rows.map((r) => `<tr><th class="pad-sticky">${entityMark(r.ref, tab)}</th>${r.cells.map((c) => {
      const key = `${tab}|${r.ref}|${c.position}`;
      const mine = person && c.userIds.includes(person);
      const ink = c.pct >= 55 ? "#1a1204" : "var(--text)";
      const label = c.userIds.length ? String(Math.round(c.pct)) : "";
      return `<td><button type="button" class="pad-cell ${mine ? "mine" : ""}" data-heat="${esc(key)}" aria-pressed="${key === heat}" aria-label="${esc(entityName(r.ref, tab))} en la P${c.position}, ${c.userIds.length} de ${board.n}" style="background:${heatColor(c.pct)};color:${ink}">${label}</button></td>`;
    }).join("")}</tr>`).join("");
    const detail = !selected
      ? `<p class="dim pad-note">Tocá una celda para ver quiénes eligieron ese puesto.</p>`
      : `<div class="pad-picked"><b>${esc(entityName(selected.row.ref, tab))} · P${selected.cell.position}</b><span>${selected.cell.userIds.length} de ${board.n} · ${pct(selected.cell.pct)}</span>${selected.cell.userIds.length ? `<ul>${selected.cell.userIds.map((id) => `<li>${personBlock(id, 36)}</li>`).join("")}</ul>` : `<p class="dim">Nadie lo ubicó en ese puesto.</p>`}</div>`;
    return `<section class="panel">
      <div class="pad-head"><div><span class="eyebrow">Mapa de calor</span><h2>Dónde los ubicaron</h2></div>${infoBtn("heat")}</div>
      ${helpLine("heat")}
      <p class="dim pad-note">El dorado más intenso es el puesto que más gente eligió. ${tab === "drivers" ? "Cada fila es un piloto." : "Cada fila es un constructor."}</p>
      <div class="pad-legend"><i></i><span>0%</span><span>100%</span></div>
      <div class="pad-heat"><table><thead><tr><th class="pad-sticky"></th>${headCells}</tr></thead><tbody>${body}</tbody></table></div>
      <p class="dim pad-scroll">Deslizá para ver todos los puestos.</p>
      ${detail}
    </section>`;
  }

  function winsBars(entity: string): string {
    const rows = rowsOf(tab).filter((r) => !entity || r.ref === entity).slice().sort((a, b) => (b.avgWins ?? 0) - (a.avgWins ?? 0));
    const max = Math.max(1, ...rows.map((r) => r.avgWins ?? 0));
    return `<section class="panel"><div class="pad-head"><div><span class="eyebrow">Victorias previstas</span><h2>Promedio del grupo</h2></div></div>
      <div class="pad-bars">${rows.map((r) => bar(entityMark(r.ref, tab), ((r.avgWins ?? 0) / max) * 100, colourOf(r.ref, tab), dec(r.avgWins))).join("")}</div>
    </section>`;
  }

  function x2Bars(entity: string): string {
    const rows = rowsOf(tab).filter((r) => !entity || r.ref === entity);
    const voted = (entity ? rows : rows.filter((r) => r.x2Count > 0)).slice().sort((a, b) => b.x2Pct - a.x2Pct || a.ref.localeCompare(b.ref));
    const body = voted.length
      ? `<div class="pad-bars">${voted.map((r) => bar(entityMark(r.ref, tab), r.x2Pct, colourOf(r.ref, tab), `${r.x2Count} de ${board.n}`)).join("")}</div>`
      : `<p class="dim">Nadie asignó el X2 en esta categoría.</p>`;
    return `<section class="panel"><div class="pad-head"><div><span class="eyebrow">Multiplicador X2</span><h2>Quién se lo llevó</h2></div></div>${body}</section>`;
  }

  function outliers(entity: string): string {
    const list = pickOutliers(entity);
    const cards = list.map((g) => `<article class="pad-card" style="--c:${people.get(g.userId)?.color ?? "#8A8F98"}">
      ${personBlock(g.userId, 52)}
      <p>${outlierText(g)}</p>
      <div class="pad-card-foot">${entityMark(g.ref, g.category)}<span>${fieldLine(g)}</span></div>
    </article>`).join("");
    return `<section class="panel">
      <div class="pad-head"><div><span class="eyebrow">Lejos del resto</span><h2>Predicciones más distintas</h2></div></div>
      <p class="dim pad-note">Una predicción distinta no es una predicción incorrecta. Si rinde o no, lo dice el campeonato.</p>
      ${list.length ? `<div class="pad-grid pad-grid-2">${cards}</div>` : `<p class="dim">Con este filtro, nadie se apartó del resto por un margen claro.</p>`}
    </section>`;
  }

  function ranking(): string {
    const scored = board.risk.filter((r) => r.index != null).sort((a, b) => b.index! - a.index! || (people.get(a.userId)?.name ?? "").localeCompare(people.get(b.userId)?.name ?? "", "es"));
    if (scored.length < 2) {
      return `<section class="panel"><div class="pad-head"><div><span class="eyebrow">Índice de riesgo</span><h2>Quién se diferencia</h2></div></div><p class="dim">Hace falta al menos otro participante para medir quién se aparta del resto. Este índice no toca los puntos del prode.</p></section>`;
    }
    const hi = Math.round(scored[0].index! * 10) / 10;
    const lo = Math.round(scored[scored.length - 1].index! * 10) / 10;
    const bravest = scored.filter((r) => Math.round(r.index! * 10) / 10 === hi);
    const calmest = scored.filter((r) => Math.round(r.index! * 10) / 10 === lo);
    const spot = spotlight(board.calls);
    const divDriver = mostDivisive(board.drivers);
    const divTeam = mostDivisive(board.teams);
    const cards = [
      rankCard("El más arriesgado", bravest.map((r) => personBlock(r.userId, 44)).join(""), `Índice ${dec(hi)}`, "risk"),
      rankCard("El más conservador", calmest.map((r) => personBlock(r.userId, 44)).join(""), `Índice ${dec(lo)}`, "risk"),
      callCard("La apuesta más solitaria", spot.lonely, spot.lonelyTie),
      callCard("La apuesta más popular", spot.popular, spot.popularTie),
      rankCard("El piloto más divisivo", divDriver ? entityMark(divDriver.ref, "drivers") : "El grupo coincide", divDriver ? `Desvío de ${dec(divDriver.posStdev)} puestos` : "No hay un piloto que divida los puestos", "divisive"),
      rankCard("La escudería más divisiva", divTeam ? entityMark(divTeam.ref, "teams") : "El grupo coincide", divTeam ? `Desvío de ${dec(divTeam.posStdev)} puestos` : "No hay una escudería que divida los puestos", "divisive"),
    ].join("");
    const max = Math.max(hi, 1);
    const table = scored.map((r) => `<article class="pad-score ${r.userId === person ? "on" : ""}"><div>${personBlock(r.userId, 40)}</div><b>${dec(r.index)}</b><span class="pad-bar-track"><i style="width:${((r.index ?? 0) / max) * 100}%;background:${people.get(r.userId)?.color ?? "#E5BD62"}"></i></span></article>`).join("");
    return `<section class="panel">
      <div class="pad-head"><div><span class="eyebrow">Solo estadística</span><h2>Ranking de riesgo</h2></div>${infoBtn("risk")}</div>
      <p class="dim pad-note">Mide distancia respecto del resto. No suma ni resta puntos.</p>
      ${helpLine("risk")}
      <div class="pad-grid pad-grid-3">${cards}</div>
      <div class="pad-scores">${table}</div>
      <details class="pad-formula"><summary>Cómo se calcula el índice</summary><p>${HELP.risk}</p></details>
    </section>`;
  }

  function reality(entity: string): string {
    const final = d.season.status === "finalizada";
    const rows = board.reality.filter((r) => r.category === tab && (!entity || r.ref === entity));
    if (!board.reality.length) {
      return `<section class="panel"><div class="pad-head"><div><span class="eyebrow">Quién tuvo razón</span><h2>Contra la Fórmula 1</h2></div></div><p class="dim">Cuando haya resultados, esta parte compara la predicción colectiva con la clasificación real. Se actualiza después de cada Gran Premio.</p></section>`;
    }
    const against = board.against.filter((a) => a.category === tab && (!entity || a.ref === entity) && (!person || a.userId === person));
    const popularMiss = rows.filter((r) => r.modePos.length > 0 && r.modeCount / board.n >= 0.5 && r.modePos.every((m) => Math.abs(m - r.actualPos) >= 2));
    const beating = rows.filter((r) => r.posGap >= 2 || (Math.abs(r.posGap) < 2 && r.winsGap >= 3)).sort((a, b) => b.posGap - a.posGap || b.winsGap - a.winsGap);
    const disappointing = rows.filter((r) => r.posGap <= -2 || (Math.abs(r.posGap) < 2 && r.winsGap <= -3)).sort((a, b) => a.posGap - b.posGap || a.winsGap - b.winsGap);
    const blocks = [
      story("Apuestas distintas que se están cumpliendo", against.filter((a) => a.risky).slice(0, 4).map(againstCard)),
      story("Apuestas populares que no coinciden", popularMiss.slice(0, 4).map(missCard)),
      story("Acertaron contra el consenso", against.filter((a) => !a.risky).slice(0, 4).map(againstCard)),
      story("Por encima de lo que el grupo esperaba", beating.slice(0, 4).map((r) => expectCard(r, true))),
      story("Por debajo de lo que el grupo esperaba", disappointing.slice(0, 4).map((r) => expectCard(r, false))),
    ].filter(Boolean).join("");
    return `<section class="panel">
      <div class="pad-head"><div><span class="eyebrow">Quién tuvo razón</span><h2>Contra la Fórmula 1</h2></div>${chip(final ? "Resultado definitivo" : "Resultado provisorio", final ? "chip-gold" : "")}</div>
      <p class="dim pad-note">${final ? "La temporada está cerrada: esta lectura ya no cambia." : "Lectura provisoria. Se actualiza con la clasificación real después de cada Gran Premio."} ${infoBtn("reality")}</p>
      ${helpLine("reality")}
      ${blocks || `<p class="dim">Por ahora el resultado no se aparta del consenso en este filtro.</p>`}
    </section>`;
  }

  function againstCard(a: AgainstCall): string {
    return `<article class="pad-card" style="--c:${people.get(a.userId)?.color ?? "#8A8F98"}">${personBlock(a.userId, 44)}<p>${esc(people.get(a.userId)?.name ?? "Alguien")} ubicó a ${esc(entityName(a.ref, a.category))} en la P${a.ownPos}. El resto lo tenía alrededor de la P${dec(a.othersMean)} y el resultado va en la P${a.actualPos}.</p></article>`;
  }

  function missCard(r: RealityRow): string {
    return `<article class="pad-card">${entityMark(r.ref, r.category)}<p>El ${pct((r.modeCount / board.n) * 100)} lo ubicó en ${modeText(r.modePos, false, "pos")}. El resultado va en la P${r.actualPos}.</p></article>`;
  }

  function expectCard(r: RealityRow, up: boolean): string {
    const wins = Math.abs(r.winsGap) >= 2 ? ` En victorias, el grupo estimaba ${dec(r.avgWins)} y lleva ${r.actualWins}.` : "";
    const line = up
      ? `${esc(entityName(r.ref, r.category))} va en la P${r.actualPos}. El grupo lo esperaba alrededor de la P${dec(r.avgPos)}.${wins}`
      : `El grupo esperaba a ${esc(entityName(r.ref, r.category))} alrededor de la P${dec(r.avgPos)} y va en la P${r.actualPos}.${wins}`;
    return `<article class="pad-card">${entityMark(r.ref, r.category)}<p>${line}</p></article>`;
  }

  function pickOutliers(entity: string): Gap[] {
    const match = (g: Gap) => g.category === tab && (!entity || g.ref === entity) && (!person || g.userId === person) && (kind === "all" || g.field === kind);
    const pool = board.gaps.filter(match);
    const take = (field: PadField, min: number, limit: number) => pool.filter((g) => g.field === field && (field === "x2" ? g.support <= Math.max(1, Math.floor(board.n / 3)) : Math.abs(g.own - (g.othersMean ?? g.own)) >= min)).slice(0, limit);
    if (kind === "position") return take("position", 2, 6);
    if (kind === "wins") return take("wins", 2, 6);
    if (kind === "x2") return take("x2", 0, 6);
    return [...take("position", 2, 3), ...take("wins", 2, 2), ...take("x2", 0, 2)];
  }

  function outlierText(g: Gap): string {
    const name = esc(people.get(g.userId)?.name ?? "Alguien");
    const who = esc(entityName(g.ref, g.category));
    if (g.field === "position") return `Mientras el resto pronosticó a ${who} alrededor de la P${dec(g.othersMean)}, ${name} lo ubicó en la P${g.own}.`;
    if (g.field === "wins") return `El resto le asignó ${dec(g.othersMean)} victorias a ${who}. ${name} puso ${g.own}.`;
    return `${name} le dio el X2 a ${who}. Lo eligieron ${g.support} de ${board.n}.`;
  }

  function fieldLine(g: Gap): string {
    if (g.field === "position") return `P${g.own} · resto P${dec(g.othersMean)}`;
    if (g.field === "wins") return `${g.own} vict. · resto ${dec(g.othersMean)}`;
    return `X2 · ${g.support} de ${board.n}`;
  }

  function callCard(title: string, call: GroupCall | null, tie: boolean): string {
    if (!call) return rankCard(title, "Sin datos", "Todavía no hay una elección para destacar.", "consensus");
    const who = call.userIds.map((id) => people.get(id)?.name ?? "Alguien");
    const what = call.field === "position" ? `la P${call.value}` : call.field === "wins" ? `${call.value} victorias` : "el X2";
    const line = `${who.join(", ")} ${who.length > 1 ? "eligieron" : "eligió"} ${what} para ${entityName(call.ref, call.category)}.`;
    return rankCard(title, esc(line), `${call.userIds.length} de ${board.n}${tie ? " · hay otras con el mismo respaldo" : ""}`, "consensus");
  }

  function rowsOf(category: PadCategory): EntityConsensus[] {
    return category === "drivers" ? board.drivers : board.teams;
  }

  function entityName(ref: string, category: PadCategory): string {
    return category === "teams" ? ref : driverLabel(d.drivers, ref).name;
  }

  function colourOf(ref: string, category: PadCategory): string {
    return category === "teams" ? teamColour(d.teams, ref) : driverLabel(d.drivers, ref).colour;
  }

  function entityMark(ref: string, category: PadCategory): string {
    if (category === "teams") return `<span class="pad-who" style="--c:${colourOf(ref, category)}">${crestMark(ref)}<span>${esc(ref)}</span></span>`;
    const row = d.drivers.find((x) => String(x.driver_number) === ref);
    const lab = driverLabel(d.drivers, ref);
    return `<span class="pad-who" style="--c:${lab.colour}">${flagMark(row?.country_code, lab.short)}${crestMark(lab.team)}<span>${esc(lab.name)}</span></span>`;
  }

  function personBlock(id: string, size: number): string {
    const p = people.get(id);
    const profile: Pick<Profile, "display_name" | "avatar_url" | "chart_color"> = p?.profile ?? { display_name: p?.name ?? "Participante", avatar_url: null, chart_color: p?.color ?? "#1F232C" };
    return `<span class="pad-person">${avatar(p?.profile ?? profile, size, { ring: p?.color })}<span class="pad-name">${p?.profile ? identHtml(p.profile) : esc(p?.name ?? "Participante")}</span></span>`;
  }

  function tabs(): string {
    return `<div class="tabs" role="tablist"><button type="button" role="tab" data-tab="drivers" aria-selected="${tab === "drivers"}">Pilotos</button><button type="button" role="tab" data-tab="teams" aria-selected="${tab === "teams"}">Constructores</button></div>`;
  }
}

mount(
  <Boot active="paddock">
    {() => <DomPage run={page} />}
  </Boot>,
);

function actualMap(d: SeasonData, kind: "driver" | "team"): Record<string, { position: number; wins: number }> {
  const out: Record<string, { position: number; wins: number }> = {};
  for (const s of d.standings) if (s.kind === kind) out[s.entry] = { position: s.position, wins: Number(s.wins) || 0 };
  return out;
}

function leaders(rows: EntityConsensus[], value: (r: EntityConsensus) => number): EntityConsensus[] {
  const top = Math.max(0, ...rows.map(value));
  return rows.filter((r) => value(r) === top && top > 0);
}

function card(title: string, help: string, body: string, fig: string): string {
  return `<article class="pad-card"><header><span class="eyebrow">${esc(title)}</span>${infoBtn(help)}</header><p>${body}</p><b class="pad-fig">${fig}</b></article>`;
}

function rankCard(title: string, body: string, foot: string, help: string): string {
  return `<article class="pad-card"><header><span class="eyebrow">${esc(title)}</span>${infoBtn(help)}</header><div class="pad-card-body">${body}</div><p class="dim">${foot}</p></article>`;
}

function story(title: string, cards: string[]): string {
  if (!cards.length) return "";
  return `<div class="pad-story"><h3>${esc(title)}</h3><div class="pad-grid pad-grid-2">${cards.join("")}</div></div>`;
}

function bar(label: string, width: number, colour: string, value: string): string {
  return `<div class="pad-bar">${label}<span class="pad-bar-track"><i style="width:${Math.max(0, Math.min(100, width)).toFixed(1)}%;background:${esc(colour)}"></i></span><b>${esc(value)}</b></div>`;
}

let openHelp: string | null = null;

function infoBtn(id: string): string {
  return `<button type="button" class="pad-info" data-help="${id}" aria-expanded="${openHelp === id}" aria-label="Qué significa este dato">i</button>`;
}

function helpLine(...ids: string[]): string {
  if (!openHelp || !ids.includes(openHelp)) return "";
  return `<p class="pad-help">${esc(HELP[openHelp] ?? "")}</p>`;
}

function modeText(values: number[], split: boolean, field: "pos" | "wins"): string {
  if (split) return "Sin mayoría";
  if (!values.length) return "—";
  const fmt = (n: number) => (field === "pos" ? `P${n}` : String(n));
  if (values.length === 1) return fmt(values[0]);
  if (values.length === 2) return `${fmt(values[0])} y ${fmt(values[1])}`;
  return values.map(fmt).join(", ");
}

function dec(n: number | null): string {
  if (n == null || Number.isNaN(n)) return "—";
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(".", ",");
}

function pct(n: number): string {
  return `${dec(n)}%`;
}

function safeColor(c: string): string {
  return /^#[0-9A-Fa-f]{6}$/.test(c) ? c : "#8A8F98";
}
