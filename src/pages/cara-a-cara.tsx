import type { Series } from "../lib/chart";
import { lineChart } from "../lib/chart";
import { confirmedIds, driverLabel, getSeason, isOpen, loadPredictions, loadSeason, personColour, sealPublic, teamColour, type HistoryRow, type Profile, type SeasonData } from "../lib/data";
import { asRanking, compareCategory, type CategoryCompare, type ComparedRow, type ComparedSide } from "../lib/h2h";
import { crestMark, flagMark } from "../lib/identity";
import { chartLook, identHtml } from "../lib/marks";
import { icon } from "../lib/icons";
import { $, avatar, empty, esc, pageHead, sealedBanner } from "../lib/ui";
import { DomPage } from "../react/dom-page";
import { Boot, mount } from "../react/layout";

type Tab = "driver" | "team";
type ChartMode = "position" | "points" | "delta";

const safeColor = (c: string) => (/^#[0-9A-Fa-f]{6}$/.test(c) ? c : "#8A8F98");
const fmtDiff = (n: number) => (n > 0 ? `+${n}` : String(n));
const shown = (n: number | null) => (n == null ? "—" : String(n));

async function page(me: Profile | null, main: HTMLElement) {
  const season = await getSeason();
  if (!season) {
    main.innerHTML = pageHead("Head to head", "Cara a cara", "Dos participantes, las mismas predicciones y los puntos que las separan.") + empty("users", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, el cara a cara va a aparecer acá.");
    return;
  }
  const d = sealPublic(await loadSeason(season));
  const ids = orderIds(d);
  if (ids.length < 2) {
    main.innerHTML = pageHead("Head to head", "Cara a cara", "Dos participantes, las mismas predicciones y los puntos que las separan.") + empty("users", "Hacen falta dos participantes", "Cuando haya dos inscripciones confirmadas, vas a poder enfrentarlos.");
    return;
  }

  const locked = isOpen(d) && me?.role !== "admin";
  const preds = new Map<string, { drivers: ReturnType<typeof asRanking>; teams: ReturnType<typeof asRanking> }>();
  if (!locked) {
    for (const row of await loadPredictions(season.year)) preds.set(row.user_id, { drivers: asRanking(row.drivers), teams: asRanking(row.teams) });
  }

  const params = new URLSearchParams(location.search);
  let aId = ids.includes(params.get("a") ?? "") ? params.get("a")! : ids[0];
  let bId = ids.includes(params.get("b") ?? "") && params.get("b") !== aId ? params.get("b")! : ids.find((id) => id !== aId)!;
  const asked = Number(params.get("r"));
  const rounds = [...new Set(d.history.map((h) => h.round))].sort((a, b) => a - b);
  let round: number | null = rounds.includes(asked) ? asked : null;
  let tab: Tab = "driver";
  let mode: ChartMode = "position";
  const open = new Set<string>();

  const colour = (id: string) => safeColor(personColour(d.profiles.get(id), Math.max(0, d.prode.findIndex((r) => r.user_id === id))));
  const nameOf = (id: string) => d.profiles.get(id)?.display_name ?? "Participante";

  main.innerHTML = `${pageHead("Head to head", "Cara a cara", "Dos participantes, las mismas predicciones y los puntos que las separan.")}${d.sealed ? sealedBanner(d.sealedLabels) : ""}<div id="stage"></div>`;
  const stage = $("#stage")!;

  const paint = () => {
    const y = window.scrollY;
    const ca = colour(aId);
    const cb = colour(bId);
    const drivers = compareCategory(preds.get(aId)?.drivers, preds.get(bId)?.drivers, actuals(d, "driver"), d.rules);
    const teams = compareCategory(preds.get(aId)?.teams, preds.get(bId)?.teams, actuals(d, "team"), d.rules);
    stage.innerHTML = `<div class="h2h" style="--a:${ca};--b:${cb}">
      ${board(d, ids, aId, bId, colour)}
      ${tableBlock(d, tab, locked, tab === "driver" ? drivers : teams, nameOf(aId), nameOf(bId), open, identHtml(d.profiles.get(aId)), identHtml(d.profiles.get(bId)))}
      ${summary(d, drivers, teams, nameOf(aId), nameOf(bId), locked)}
      ${evolution(d, aId, bId, ca, cb, rounds, round, mode, nameOf)}
    </div>`;
    window.scrollTo(0, y);
  };

  stage.addEventListener("change", (ev) => {
    const t = ev.target;
    if (!(t instanceof HTMLSelectElement)) return;
    if (t.id === "pick-a") setSide("a", t.value);
    else if (t.id === "pick-b") setSide("b", t.value);
    else if (t.id === "pick-round") {
      round = t.value === "" ? null : Number(t.value);
      remember();
      paint();
    }
  });
  stage.addEventListener("click", (ev) => {
    const target = ev.target;
    if (!(target instanceof Element)) return;
    const detail = target.closest<HTMLButtonElement>("[data-detail]");
    if (detail) {
      const key = detail.dataset.detail!;
      if (open.has(key)) open.delete(key);
      else open.add(key);
      paint();
      return;
    }
    const tabBtn = target.closest<HTMLButtonElement>("[data-tab]");
    if (tabBtn) {
      tab = tabBtn.dataset.tab === "team" ? "team" : "driver";
      paint();
      return;
    }
    const modeBtn = target.closest<HTMLButtonElement>("[data-mode]");
    if (modeBtn && modeBtn.dataset.mode) {
      mode = modeBtn.dataset.mode as ChartMode;
      paint();
    }
  });

  paint();

  function setSide(side: "a" | "b", id: string) {
    if (!ids.includes(id)) return;
    if (side === "a") {
      aId = id;
      if (bId === id) bId = ids.find((x) => x !== id) ?? bId;
    } else {
      bId = id;
      if (aId === id) aId = ids.find((x) => x !== id) ?? aId;
    }
    remember();
    paint();
  }

  function remember() {
    const p = new URLSearchParams(location.search);
    p.set("a", aId);
    p.set("b", bId);
    if (round == null) p.delete("r");
    else p.set("r", String(round));
    history.replaceState(null, "", `${location.pathname}?${p}`);
  }
}

mount(
  <Boot active="cara-a-cara">
    {(me) => <DomPage run={(main) => page(me, main)} />}
  </Boot>,
);

function orderIds(d: SeasonData): string[] {
  const rank = new Map(d.prode.map((r) => [r.user_id, r.position]));
  return confirmedIds(d).sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999) || (d.profiles.get(a)?.display_name ?? "").localeCompare(d.profiles.get(b)?.display_name ?? "", "es"));
}

function actuals(d: SeasonData, kind: "driver" | "team") {
  return d.standings.filter((s) => s.kind === kind).map((s) => ({ ref: s.entry, position: s.position, wins: Number(s.wins) || 0 }));
}

function board(d: SeasonData, ids: string[], aId: string, bId: string, colour: (id: string) => string): string {
  return `<div class="h2h-board">
      <label class="field"><span>Izquierda</span><select id="pick-a">${options(d, ids, aId, bId)}</select></label>
      <div class="h2h-gap" aria-hidden="true"></div>
      <label class="field"><span>Derecha</span><select id="pick-b">${options(d, ids, bId, aId)}</select></label>
    </div>
    <div class="h2h-board cards">
      ${sideCard(d, aId, colour(aId))}
      <div class="h2h-vs" aria-hidden="true">VS</div>
      ${sideCard(d, bId, colour(bId))}
    </div>
    ${heroBar(d, aId, bId)}`;
}

function options(d: SeasonData, ids: string[], selected: string, blocked: string): string {
  return ids
    .map((id) => {
      const row = d.prode.find((r) => r.user_id === id);
      const extra = d.sealed || !row ? "" : ` · P${row.position} · ${row.total_points} pts`;
      return `<option value="${esc(id)}" ${id === selected ? "selected" : ""} ${id === blocked ? "disabled" : ""}>${esc(d.profiles.get(id)?.display_name ?? "Participante")}${extra}</option>`;
    })
    .join("");
}

function sideCard(d: SeasonData, id: string, color: string): string {
  const p = d.profiles.get(id);
  const row = d.prode.find((r) => r.user_id === id);
  return `<article class="h2h-side" style="--c:${color}">
    <a href="participante.html?user=${esc(id)}">${avatar(p, 96, { ring: color })}</a>
    <a class="h2h-name" href="participante.html?user=${esc(id)}">${identHtml(p)}</a>
    <p class="h2h-pos">${d.sealed ? "Oculto" : row ? `P${row.position}` : "Sin puntos"}</p>
    <p class="h2h-pts">${d.sealed ? "Oculto" : row ? `${row.total_points} pts` : "0 pts"}</p>
  </article>`;
}

function heroBar(d: SeasonData, aId: string, bId: string): string {
  if (d.sealed) return `<div class="h2h-hero-bar"><div class="h2h-hero-scale"><span>Oculto</span><span>—</span><span>Oculto</span></div></div>`;
  const a = d.prode.find((r) => r.user_id === aId)?.total_points ?? 0;
  const b = d.prode.find((r) => r.user_id === bId)?.total_points ?? 0;
  return `<div class="h2h-hero-bar">${track(a, b)}<div class="h2h-hero-scale"><span>${a} pts</span><span>${fmtDiff(a - b)}</span><span>${b} pts</span></div></div>`;
}

function track(a: number, b: number): string {
  const sum = a + b;
  const aw = sum > 0 ? (a / sum) * 100 : 50;
  return `<div class="h2h-track" aria-hidden="true"><i class="a" style="width:${aw.toFixed(2)}%"></i><i class="b" style="width:${(100 - aw).toFixed(2)}%"></i></div>`;
}

function tableBlock(d: SeasonData, tab: Tab, locked: boolean, cmp: CategoryCompare, nameA: string, nameB: string, open: Set<string>, markA = "", markB = ""): string {
  const tabs = `<div class="tabs" role="tablist">
    <button type="button" role="tab" data-tab="driver" aria-selected="${tab === "driver"}">Pilotos</button>
    <button type="button" role="tab" data-tab="team" aria-selected="${tab === "team"}">Constructores</button>
  </div>`;
  if (locked) {
    return `<section class="panel h2h-block">${tabs}<div class="lock-card">${icon.lock}<p>La comparación de predicciones se publica cuando cierran las inscripciones.</p></div></section>`;
  }
  if (!cmp.rows.length) {
    return `<section class="panel h2h-block">${tabs}${empty("flag", "Sin predicciones para comparar", "Cuando los dos tengan una predicción cargada, cada piloto y cada constructor va a aparecer en la misma fila.")}</section>`;
  }
  const noun = tab === "driver" ? "Piloto" : "Constructor";
  const body = cmp.rows.map((row) => renderRow(d, tab, row, nameA, nameB, open.has(`${tab}:${row.ref}`))).join("");
  return `<section class="panel h2h-block">
    <div class="panel-head h2h-head"><div><span class="eyebrow">Misma fila, los dos pronósticos</span><h2>${noun}s</h2></div>${tabs}</div>
    <p class="dim h2h-note">El verde marca quién sumó más puntos en esa fila. El gris es un empate. El X2 duplica la fila de quien lo eligió.</p>
    <div class="h2h-mobi">${cmp.rows.map((row) => mobileCard(d, tab, row, nameA, nameB, open.has(`${tab}:${row.ref}`))).join("")}</div>
    <div class="table-wrap"><table class="data h2h-table"><colgroup><col class="h2h-col-name"><col span="8"><col><col class="h2h-col-act"></colgroup><thead>
      <tr>
        <th rowspan="2">${noun}</th>
        <th colspan="2" class="c h2h-ah">${markA || esc(clip(nameA))}</th>
        <th colspan="2" class="c">Real</th>
        <th colspan="2" class="c h2h-bh">${markB || esc(clip(nameB))}</th>
        <th colspan="2" class="c">Puntos</th>
        <th rowspan="2" class="r">Dif</th>
        <th rowspan="2"></th>
      </tr>
      <tr><th class="h2h-as">Pos</th><th class="h2h-as">Vict</th><th>Pos</th><th>Vict</th><th class="h2h-bs">Pos</th><th class="h2h-bs">Vict</th><th class="h2h-ah">${markA || esc(clip(nameA))}</th><th class="h2h-bh">${markB || esc(clip(nameB))}</th></tr>
    </thead><tbody>${body}</tbody></table></div>
  </section>`;
}

function mobileCard(d: SeasonData, tab: Tab, row: ComparedRow, nameA: string, nameB: string, opened: boolean): string {
  const tie = row.diff === 0;
  const label = entryLabel(d, tab, row.ref);
  const key = `${tab}:${row.ref}`;
  const real = row.realPosition == null ? "Sin resultado real" : `Real P${row.realPosition} · ${row.realWins ?? 0} victorias`;
  return `<article class="h2h-rowcard${tie ? " tie" : ""}">
    <div class="h2h-rowtop"><span class="who">${label.mark}<span class="team-bar" style="background:${label.colour}"></span><b>${esc(label.name)}</b></span><b class="h2h-rowdiff">${d.sealed ? "Oculto" : fmtDiff(row.diff)}</b></div>
    <p class="dim">${real}</p>
    ${mobileLine(nameA, row.a, row.diff > 0, "a", d.sealed === true)}
    ${mobileLine(nameB, row.b, row.diff < 0, "b", d.sealed === true)}
    <button type="button" class="h2h-more" data-detail="${esc(key)}" aria-expanded="${opened}">${opened ? "Cerrar" : "Detalle"}</button>
    <div class="h2h-split"${opened ? "" : " hidden"}>${breakdown(row.a, nameA, d.sealed === true)}${breakdown(row.b, nameB, d.sealed === true)}</div>
  </article>`;
}

function mobileLine(name: string, side: ComparedSide, win: boolean, which: "a" | "b", sealed = false): string {
  const x2 = side.x2 ? ` <span class="x2-tag">X2</span>` : "";
  const pred = side.position == null ? "Sin predicción" : `P${side.position}${x2} · ${side.wins ?? 0} vict`;
  const pts = sealed ? "Oculto" : side.score ? String(side.score.total) : "—";
  return `<div class="h2h-rowline"><span class="${which}">${esc(name)}</span><span>${pred}</span><b class="${win && !sealed ? "h2h-win" : ""}">${pts}</b></div>`;
}

function clip(name: string): string {
  return name.length > 14 ? `${name.slice(0, 13)}…` : name;
}

function renderRow(d: SeasonData, tab: Tab, row: ComparedRow, nameA: string, nameB: string, opened: boolean): string {
  const tie = row.diff === 0;
  const aWin = row.diff > 0;
  const bWin = row.diff < 0;
  const label = entryLabel(d, tab, row.ref);
  const key = `${tab}:${row.ref}`;
  return `<tr class="${tie ? "tie" : ""}">
    <td><span class="who">${label.mark}<span class="team-bar" style="background:${label.colour}"></span><b>${esc(label.name)}</b></span></td>
    ${predCells(row.a)}
    <td class="r">${row.realPosition == null ? "—" : `P${row.realPosition}`}</td>
    <td class="r">${row.realWins == null ? "—" : row.realWins}</td>
    ${predCells(row.b)}
    <td class="r h2h-pa${aWin && !d.sealed ? " h2h-win" : ""}">${d.sealed ? "Oculto" : row.a.score ? row.a.score.total : "—"}</td>
    <td class="r h2h-pb${bWin && !d.sealed ? " h2h-win" : ""}">${d.sealed ? "Oculto" : row.b.score ? row.b.score.total : "—"}</td>
    <td class="r">${d.sealed ? "—" : fmtDiff(row.diff)}</td>
    <td><button type="button" class="h2h-more" data-detail="${esc(key)}" aria-expanded="${opened}">${opened ? "Cerrar" : "Detalle"}</button></td>
  </tr>
  <tr class="h2h-detail"${opened ? "" : " hidden"}><td colspan="11"><div class="h2h-split">${breakdown(row.a, nameA, d.sealed === true)}${breakdown(row.b, nameB, d.sealed === true)}</div></td></tr>`;
}

function predCells(side: ComparedSide): string {
  const x2 = side.x2 ? ` <span class="x2-tag">X2</span>` : "";
  return `<td class="r">${side.position == null ? "—" : `P${side.position}`}${x2}</td><td class="r">${side.wins == null ? "—" : side.wins}</td>`;
}

function breakdown(side: ComparedSide, name: string, sealed = false): string {
  if (sealed) return `<div><span class="eyebrow">${esc(name)}</span><p>Los puntos de esta fila están ocultos con el cierre.</p></div>`;
  if (side.position == null) return `<div><span class="eyebrow">${esc(name)}</span><p>Sin predicción en esta fila.</p></div>`;
  if (!side.score) return `<div><span class="eyebrow">${esc(name)}</span><p>Todavía no puntúa: no hay resultado real.</p></div>`;
  const extra = side.score.total - side.score.base;
  return `<div><span class="eyebrow">${esc(name)}</span><p>Posición <b>${side.score.positionPoints}</b> · Victorias <b>${side.score.winsPoints}</b> · Extra X2 <b>${extra}</b> · Total <b>${side.score.total}</b></p></div>`;
}

function entryLabel(d: SeasonData, tab: Tab, ref: string): { name: string; colour: string; mark: string } {
  if (tab === "driver") {
    const label = driverLabel(d.drivers, ref);
    const drv = d.drivers.find((x) => String(x.driver_number) === ref);
    return { name: label.name, colour: safeColor(label.colour), mark: flagMark(drv?.country_code, drv?.acronym) };
  }
  return { name: ref, colour: safeColor(teamColour(d.teams, ref)), mark: crestMark(ref) };
}

function summary(d: SeasonData, drivers: CategoryCompare, teams: CategoryCompare, nameA: string, nameB: string, locked: boolean): string {
  if (d.sealed) return `<section class="h2h-block"><div class="alert alert-gold">El puntaje del enfrentamiento está oculto junto con el resto de los puntos.</div></section>`;
  if (locked) return "";
  const aTotal = drivers.aPoints + teams.aPoints;
  const bTotal = drivers.bPoints + teams.bPoints;
  const calls = decisive(d, drivers, teams, nameA, nameB);
  return `<section class="h2h-block">
    <div class="panel-head"><div><span class="eyebrow">Campeonato actual</span><h2>Resumen del enfrentamiento</h2></div></div>
    <div class="h2h-meters">
      ${pairMeter("Puntaje general", aTotal, bTotal)}
      ${pairMeter("Puntaje en pilotos", drivers.aPoints, drivers.bPoints)}
      ${pairMeter("Puntaje en constructores", teams.aPoints, teams.bPoints)}
      ${pairMeter("Posiciones exactas", drivers.aExactPositions + teams.aExactPositions, drivers.bExactPositions + teams.bExactPositions)}
      ${pairMeter("Victorias acertadas", drivers.aExactWins + teams.aExactWins, drivers.bExactWins + teams.bExactWins)}
      ${pairMeter("Puntos extra del X2", drivers.aX2 + teams.aX2, drivers.bX2 + teams.bX2)}
      ${pairMeter("Filas ganadas", drivers.aRows + teams.aRows, drivers.bRows + teams.bRows)}
      ${soloMeter("Filas empatadas", String(drivers.ties + teams.ties), "Mismo puntaje en la fila")}
      ${soloMeter("Diferencia total", fmtDiff(aTotal - bTotal), aTotal === bTotal ? "Empate" : aTotal > bTotal ? `A favor de ${nameA}` : `A favor de ${nameB}`)}
    </div>
    <h3 class="h2h-sub">Dónde se definió</h3>
    ${calls || `<p class="dim">Todavía ninguna predicción separa a los dos.</p>`}
  </section>`;
}

function pairMeter(label: string, a: number, b: number): string {
  return `<article class="h2h-meter"><span class="eyebrow">${esc(label)}</span><div class="h2h-meter-row"><b class="l">${a}</b>${track(a, b)}<b class="r">${b}</b></div></article>`;
}

function soloMeter(label: string, value: string, note: string): string {
  return `<article class="h2h-meter"><span class="eyebrow">${esc(label)}</span><b class="h2h-solo">${esc(value)}</b><span class="dim">${esc(note)}</span></article>`;
}

function decisive(d: SeasonData, drivers: CategoryCompare, teams: CategoryCompare, nameA: string, nameB: string): string {
  const rows = [
    ...drivers.rows.map((r) => ({ kind: "Piloto", name: entryLabel(d, "driver", r.ref).name, diff: r.diff, a: r.a.score?.total ?? 0, b: r.b.score?.total ?? 0 })),
    ...teams.rows.map((r) => ({ kind: "Constructor", name: entryLabel(d, "team", r.ref).name, diff: r.diff, a: r.a.score?.total ?? 0, b: r.b.score?.total ?? 0 })),
  ]
    .filter((r) => r.diff !== 0)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.name.localeCompare(b.name, "es"))
    .slice(0, 3);
  if (!rows.length) return "";
  return `<div class="h2h-calls">${rows
    .map(
      (r) => `<article class="h2h-call"><span class="eyebrow">${esc(r.kind)}</span><strong>${esc(r.name)}</strong><p><b class="l">${r.a}</b><span class="dim">${esc(clip(nameA))}</span></p><p><b class="r">${r.b}</b><span class="dim">${esc(clip(nameB))}</span></p><span class="h2h-gap-note">${Math.abs(r.diff)} pts de diferencia</span></article>`,
    )
    .join("")}</div>`;
}

function evolution(
  d: SeasonData,
  aId: string,
  bId: string,
  ca: string,
  cb: string,
  rounds: number[],
  round: number | null,
  mode: ChartMode,
  nameOf: (id: string) => string,
): string {
  const names = new Map(d.history.map((h) => [h.round, h.race_name]));
  const options = [`<option value="" ${round == null ? "selected" : ""}>Todas las fechas</option>`]
    .concat(rounds.map((r) => `<option value="${r}" ${r === round ? "selected" : ""}>R${r}${names.get(r) ? ` · ${esc(names.get(r))}` : ""}</option>`))
    .join("");
  const shownRounds = round == null ? rounds : rounds.filter((r) => r <= round);
  const snapRound = round ?? rounds[rounds.length - 1];
  const snap = snapRound == null ? "" : snapshot(d, aId, bId, snapRound, names.get(snapRound) ?? null, nameOf);
  const chart = shownRounds.length
    ? draw(d, aId, bId, ca, cb, shownRounds, names, mode, nameOf)
    : empty("chart", d.sealed ? "Puntos ocultos" : "Todavía no hay fechas guardadas", d.sealed ? "El gráfico vuelve cuando el administrador publique los puntos." : "El gráfico usa la foto real del prode que queda almacenada después de cada Gran Premio.");
  return `<section class="panel h2h-block">
    <div class="panel-head h2h-head">
      <div><span class="eyebrow">Fotos guardadas del prode</span><h2>Evolución del enfrentamiento</h2></div>
      ${rounds.length ? `<label class="field h2h-round"><span>Gran Premio</span><select id="pick-round">${options}</select></label>` : ""}
    </div>
    ${snap}
    <div class="tabs" role="tablist">
      <button type="button" data-mode="position" aria-selected="${mode === "position"}">Posición</button>
      <button type="button" data-mode="points" aria-selected="${mode === "points"}">Puntaje</button>
      <button type="button" data-mode="delta" aria-selected="${mode === "delta"}">Diferencia</button>
    </div>
    ${chart}
  </section>`;
}

function snapshot(d: SeasonData, aId: string, bId: string, round: number, race: string | null, nameOf: (id: string) => string): string {
  const a = at(d, aId, round);
  const b = at(d, bId, round);
  const diff = a.total == null || b.total == null ? null : a.total - b.total;
  return `<div class="h2h-snap">
    <p class="dim">R${round}${race ? ` · ${esc(race)}` : ""}</p>
    <div class="h2h-snap-grid">
      ${snapSide(identHtml(d.profiles.get(aId)), a)}
      <div class="h2h-snap-diff"><span class="eyebrow">Diferencia</span><b>${diff == null ? "—" : fmtDiff(diff)}</b></div>
      ${snapSide(identHtml(d.profiles.get(bId)), b)}
    </div>
    <div class="h2h-meters slim">
      ${pairMeter("Puntaje general", a.total ?? 0, b.total ?? 0)}
      ${pairMeter("Puntaje en pilotos", a.drivers ?? 0, b.drivers ?? 0)}
      ${pairMeter("Puntaje en constructores", a.teams ?? 0, b.teams ?? 0)}
    </div>
  </div>`;
}

function snapSide(name: string, row: { position: number | null; total: number | null }): string {
  return `<div class="h2h-snap-side"><span class="eyebrow">${name}</span><b>${row.position == null ? "—" : `P${row.position}`}</b><span>${shown(row.total)} pts</span></div>`;
}

function at(d: SeasonData, id: string, round: number): { position: number | null; total: number | null; drivers: number | null; teams: number | null } {
  const row = d.history.find((h) => h.user_id === id && h.round === round);
  if (!row) return { position: null, total: null, drivers: null, teams: null };
  return { position: row.position, total: row.total_points, drivers: row.driver_points, teams: row.team_points };
}

function draw(
  d: SeasonData,
  aId: string,
  bId: string,
  ca: string,
  cb: string,
  rounds: number[],
  names: Map<number, string | null>,
  mode: ChartMode,
  nameOf: (id: string) => string,
): string {
  const series = (key: keyof Pick<HistoryRow, "position" | "total_points">, id: string, color: string): Series => {
    const by = new Map(d.history.filter((h) => h.user_id === id).map((h) => [h.round, h[key]]));
    const look = chartLook(id);
    return { id, name: nameOf(id), color, dash: look.dash, labelColor: look.labelColor, suffix: look.suffix, values: rounds.map((r) => by.get(r) ?? null) };
  };
  const labels = rounds.map((r) => `R${r}`);
  const titles = rounds.map((r) => `Ronda ${r} · ${names.get(r) ?? ""}`);
  const labelStep = window.matchMedia("(max-width: 719px)").matches && labels.length > 8 ? 4 : 1;
  if (mode === "delta") {
    const a = new Map(d.history.filter((h) => h.user_id === aId).map((h) => [h.round, h.total_points]));
    const b = new Map(d.history.filter((h) => h.user_id === bId).map((h) => [h.round, h.total_points]));
    const values = rounds.map((r) => {
      const av = a.get(r);
      const bv = b.get(r);
      return av == null || bv == null ? null : av - bv;
    });
    return lineChart({
      labels,
      titles,
      labelStep,
      mode: "points",
      signed: true,
      series: [{ id: "diff", name: `${nameOf(aId)} − ${nameOf(bId)}`, color: "var(--gold-ink)", values }],
    });
  }
  const key = mode === "position" ? "position" : "total_points";
  return lineChart({ labels, titles, labelStep, mode: mode === "position" ? "position" : "points", series: [series(key, aId, ca), series(key, bId, cb)] });
}
