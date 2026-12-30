import { clearSeasonCache, colourOf, getSeason, loadSeason, type Profile, type Season, type SeasonData } from "../lib/data";
import { crestMark, flagMark } from "../lib/identity";
import { DomPage } from "../react/dom-page";
import { Boot, mount } from "../react/layout";
import { call, must, sb } from "../lib/sb";
import { $, $$, chip, drawnCheck, empty, errorBox, esc, fmtDateTime, fromLocalInput, pageHead, setBusy, toLocalInput, toast } from "../lib/ui";
import { hallAdmin } from "../lib/hall-admin";
import { identHtml } from "../lib/marks";
import { newsDesk } from "../lib/news-admin";
import { syncPanel } from "../lib/widgets";

type Tab = "resumen" | "temporada" | "reglamento" | "participantes" | "grilla" | "carreras" | "sync" | "historial" | "diario";
const TABS: [Tab, string][] = [
  ["resumen", "Resumen"],
  ["temporada", "Temporada"],
  ["reglamento", "Reglamento"],
  ["participantes", "Participantes"],
  ["grilla", "Grilla"],
  ["carreras", "Carreras"],
  ["sync", "Sincronización"],
  ["historial", "Historial"],
  ["diario", "Diario"],
];
const STATUS_LABEL: Record<string, string> = {
  pretemporada: "Pretemporada",
  inscripciones: "Inscripciones abiertas",
  cerrada: "Inscripciones cerradas",
  en_curso: "Campeonato en curso",
  finalizada: "Campeonato finalizado",
};

interface AdminEnrollment {
  user_id: string;
  status: "pendiente" | "borrador" | "confirmada" | "rechazada";
  confirmed_at: string | null;
  created_at: string;
  predictions_updated_at: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}
interface AuditRow { id: string; action: string; details: string | null; actor_email: string | null; created_at: string }
interface Correction { kind: string; entry: string; position: number | null; wins: number | null; reason: string; created_at: string }
interface Finish { position: number | null; driver_number: number; dnf: boolean; dns: boolean; dsq: boolean }
interface RaceResult { session_key: number; p1: number; p2: number; p3: number; dnfs: number; classification: unknown; manual?: boolean }

interface State {
  seasons: Season[];
  d: SeasonData | null;
  enrollments: AdminEnrollment[];
  audit: AuditRow[];
  corrections: Correction[];
  results: RaceResult[];
}

async function load(): Promise<State> {
  const seasons = must(await sb.from("seasons").select("*").order("year", { ascending: false })) as Season[];
  const season = await getSeason({ fresh: true });
  if (!season) return { seasons, d: null, enrollments: [], audit: [], corrections: [], results: [] };
  const y = season.year;
  const [d, enr, aud, cor] = await Promise.all([
    loadSeason(season, { fresh: true }),
    sb.from("enrollments").select("user_id, status, confirmed_at, created_at, predictions_updated_at, reviewed_at, review_note").eq("season", y).order("created_at"),
    sb.from("audit_logs").select("id, action, details, actor_email, created_at").order("created_at", { ascending: false }).limit(80),
    sb.from("standing_corrections").select("kind, entry, position, wins, reason, created_at").eq("season", y),
  ]);
  const keys = d.races.map((r) => r.session_key);
  const res = keys.length
    ? await sb.from("results").select("session_key, p1, p2, p3, dnfs, classification, manual").in("session_key", keys)
    : { data: [], error: null };
  return {
    seasons,
    d,
    enrollments: must(enr) as AdminEnrollment[],
    audit: must(aud) as AuditRow[],
    corrections: must(cor) as Correction[],
    results: must(res) as RaceResult[],
  };
}

const panel = (eyebrow: string, title: string, body: string) =>
  `<div class="panel"><div class="panel-head"><div><span class="eyebrow">${esc(eyebrow)}</span><h2>${esc(title)}</h2></div></div>${body}</div>`;

const field = (label: string, input: string, hint = "") => `<label class="field"><span>${esc(label)}</span>${input}${hint ? `<small>${esc(hint)}</small>` : ""}</label>`;

async function page(me: Profile | null, main: HTMLElement) {
  if (me!.role !== "admin") {
    main.innerHTML = `<div class="panel">${empty("lock", "Acceso restringido", "Este panel es exclusivo del administrador del prode.")}</div>`;
    return;
  }
  let s = await load();
  let tab: Tab = (TABS.find(([k]) => `#${k}` === location.hash)?.[0] ?? "resumen") as Tab;
  let selectedRace = 0;

  const refresh = async () => {
    s = await load();
    render();
  };

  /** Corre una acción del admin con feedback en el botón y en pantalla */
  const act = async (btn: HTMLButtonElement | null, msgSel: string, fn: () => Promise<unknown>, ok: string) => {
    try {
      const msg = $(msgSel, main);
      if (msg) msg.innerHTML = "";
      setBusy(btn, true, "Procesando…");
      try {
        await fn();
        toast(ok);
        await refresh();
      } catch (e) {
        const box = $(msgSel, main);
        if (box) box.innerHTML = errorBox(e);
        else toast(e instanceof Error ? e.message : String(e), true);
        setBusy(btn, false);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), true);
      setBusy(btn, false);
    }
  };

  const waiting = () => s.enrollments.filter((e) => e.status === "pendiente").length;
  const confirmedList = () => s.enrollments.filter((e) => e.status === "confirmada");
  const drafts = () => s.enrollments.filter((e) => e.status === "borrador");

  function render() {
    const d = s.d;
    const y = d?.season.year;
    main.innerHTML = `${pageHead("Organización", "Panel de administración", d ? `${esc(d.season.name)} · ${STATUS_LABEL[d.season.status]}` : "Sin temporada activa")}
      <div class="admin-tabs tabs" role="tablist">${TABS.map(([k, l]) => {
        const badge = k === "participantes" && waiting() ? ` (${waiting()})` : "";
        return `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${l}${badge}</button>`;
      }).join("")}</div>
      <div id="tab"></div>`;
    $$<HTMLButtonElement>("[data-tab]", main).forEach((b) =>
      b.addEventListener("click", () => {
        tab = b.dataset.tab as Tab;
        history.replaceState(null, "", `#${tab}`);
        render();
      }),
    );
    const el = $("#tab", main);
    if (!el) return;
    if (tab === "historial") {
      void hallAdmin(el).catch((e) => {
        if (el.isConnected) el.innerHTML = errorBox(e);
      });
      return;
    }
    if (tab === "diario") {
      if (!d) {
        el.innerHTML = `<div class="panel">${empty("calendar", "Todavía no hay temporada activa", "Creá una temporada en la pestaña Temporada y marcala como activa.")}</div>`;
        return;
      }
      void newsDesk(el, d).catch((e) => {
        if (el.isConnected) el.innerHTML = errorBox(e);
      });
      return;
    }
    if (!d && tab !== "temporada") {
      el.innerHTML = `<div class="panel">${empty("calendar", "Todavía no hay temporada activa", "Creá una temporada en la pestaña Temporada y marcala como activa.")}</div>`;
      return;
    }
    ({ resumen, temporada, reglamento, participantes, grilla, carreras, sync })[tab](el, d!, y!);
  }

  // ---------- 1. Resumen ----------
  function resumen(el: HTMLElement, d: SeasonData) {
    const r = d.rules;
    el.innerHTML = `${waiting() ? `<div class="alert alert-gold" style="margin-bottom:16px">Hay ${waiting()} ${waiting() === 1 ? "predicción enviada" : "predicciones enviadas"} esperando que confirmes la participación. <a href="#participantes" id="go-requests"><b>Revisarlas</b></a></div>` : ""}
      <div class="metrics" style="margin-top:0">
        <div class="metric"><span class="eyebrow">Para confirmar</span><b>${waiting()}</b></div>
        <div class="metric"><span class="eyebrow">Confirmados</span><b>${confirmedList().length}</b></div>
        <div class="metric"><span class="eyebrow">Armando</span><b>${drafts().length}</b></div>
        <div class="metric"><span class="eyebrow">Pilotos / equipos</span><b>${d.drivers.length} / ${d.teams.length}</b></div>
      </div>
      <section class="block grid-2">
        ${panel("Temporada", d.season.name, `<dl class="kv">
          <dt>Estado</dt><dd>${STATUS_LABEL[d.season.status]}</dd>
          <dt>Apertura</dt><dd>${fmtDateTime(d.season.enrollment_open_date)}</dd>
          <dt>Cierre</dt><dd>${fmtDateTime(d.season.enrollment_close_date)}</dd>
          <dt>Carreras</dt><dd>${d.races.filter((x) => x.status !== "cancelada").length} en el calendario</dd></dl>`)}
        ${panel("Reglamento vigente", r.locked ? "Bloqueado" : "Editable", `<dl class="kv">
          <dt>Posición</dt><dd>exacta ${r.position_exact} · a uno ${r.position_near}</dd>
          <dt>Victorias</dt><dd>exactas ${r.wins_exact} · a una ${r.wins_near}</dd>
          <dt>X2</dt><dd>${r.x2_required ? "obligatorio" : "opcional"}</dd>
          <dt>Victorias equipos</dt><dd>${r.enforce_team_wins ? "igual a la suma de sus pilotos" : "libres"}</dd></dl>`)}
      </section>
      <div class="alert" style="margin-top:16px">La sincronización con OpenF1 está programada con pg_cron: cada 3 horas viernes, sábados y domingos, y una vez por día el resto de la semana. También podés correrla a mano desde la pestaña Sincronización.</div>`;
    $("#go-requests", el)?.addEventListener("click", (e) => {
      e.preventDefault();
      tab = "participantes";
      history.replaceState(null, "", "#participantes");
      render();
    });
  }

  // ---------- 2. Temporada ----------
  function temporada(el: HTMLElement, d: SeasonData | null) {
    const cur = d?.season;
    const closed = Boolean(cur?.enrollment_close_date && Date.now() >= Date.parse(cur.enrollment_close_date));
    el.innerHTML = `<div class="grid-2">
      ${panel(cur ? "Editar" : "Nueva", cur ? cur.name : "Crear temporada", `<form id="season-form" class="form-grid" novalidate>
        <div class="form-grid cols-2">
          ${field("Año", `<input type="number" name="year" min="2023" max="2100" value="${cur?.year ?? new Date().getFullYear() + 1}" ${cur ? "readonly" : ""}>`)}
          ${field("Nombre", `<input type="text" name="name" maxlength="80" value="${esc(cur?.name ?? "")}" placeholder="Temporada 2027">`)}
        </div>
        ${field("Estado", `<select name="status">${Object.entries(STATUS_LABEL).map(([k, l]) => `<option value="${k}" ${cur?.status === k ? "selected" : ""}>${l}</option>`).join("")}</select>`)}
        <div class="form-grid cols-2">
          ${field("Apertura de inscripciones (hora ARG)", `<input type="datetime-local" name="open" value="${toLocalInput(cur?.enrollment_open_date ?? null)}">`)}
          ${field("Cierre de inscripciones (hora ARG)", `<input type="datetime-local" name="close" value="${toLocalInput(cur?.enrollment_close_date ?? null)}" ${closed ? "disabled" : ""}>`, closed ? "El plazo de inscripción ya cerró. No se puede extender ni reabrir desde el panel." : "Si la primera carrera larga antes, el cierre es la largada.")}
        </div>
        ${field("Notas", `<textarea name="notes" maxlength="1000">${esc(cur?.notes ?? "")}</textarea>`)}
        <label class="check"><input type="checkbox" name="is_active" ${!cur || cur.is_active ? "checked" : ""}>${drawnCheck} Temporada activa (desactiva las demás)</label>
        <label class="check"><input type="checkbox" name="conceal_finale" ${cur?.conceal_finale ? "checked" : ""}>${drawnCheck} Ocultar todos los puntos</label>
        <p class="muted">Mientras esté activo, el grupo no ve la tabla, la evolución, las cifras ni el diario. Este panel sigue mostrando la tabla real.</p>
        <div id="season-msg"></div>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Guardar temporada</button>${cur ? `<button class="btn" type="button" id="new-season">Nueva temporada</button>` : ""}</div>
      </form>`)}
      ${panel("Todas", "Temporadas", s.seasons.length ? `<div class="list">${s.seasons
        .map((x) => `<div class="list-row"><div class="grow"><b>${esc(x.name)}</b><small>${x.year} · ${STATUS_LABEL[x.status]}</small></div>${x.is_active ? chip("Activa", "chip-green") : `<a class="btn btn-sm" href="admin.html?temporada=${x.year}#temporada">Gestionar</a>`}</div>`)
        .join("")}</div>` : empty("calendar", "Sin temporadas", "Creá la primera con el formulario."))}
    </div>`;
    const form = $<HTMLFormElement>("#season-form", el);
    if (!form) return;
    $("#new-season", el)?.addEventListener("click", () => {
      s.d = null;
      temporada(el, null);
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const close = closed ? cur!.enrollment_close_date : fromLocalInput(String(f.get("close") ?? ""));
      act(form.querySelector("button[type=submit]"), "#season-msg", async () => {
        const year = Number(f.get("year"));
        await call("admin", "save-season", {
          year,
          name: String(f.get("name") ?? ""),
          status: String(f.get("status")),
          is_active: f.get("is_active") === "on",
          enrollment_open_date: fromLocalInput(String(f.get("open") ?? "")),
          enrollment_close_date: close,
          notes: String(f.get("notes") ?? ""),
        });
        must(await sb.rpc("set_conceal_finale", { p_year: year, p_on: f.get("conceal_finale") === "on" }));
        clearSeasonCache();
      }, "Temporada guardada.");
    });
  }

  // ---------- 3. Reglamento ----------
  function reglamento(el: HTMLElement, d: SeasonData, y: number) {
    const r = d.rules;
    const locked = r.locked || d.season.scoring_locked;
    const num = (n: string, v: number) => `<input type="number" name="${n}" min="0" max="50" value="${v}" ${locked ? "disabled" : ""}>`;
    el.innerHTML = panel("Puntaje", locked ? "Reglamento bloqueado" : "Reglamento", `<form id="rules-form" class="form-grid" novalidate>
      ${locked ? `<div class="alert alert-gold">El reglamento está bloqueado y ya no se puede editar.</div>` : ""}
      <div class="form-grid cols-2">
        ${field("Posición exacta", num("position_exact", r.position_exact))}
        ${field("Diferencia de una posición", num("position_near", r.position_near))}
        ${field("Victorias exactas", num("wins_exact", r.wins_exact))}
        ${field("Diferencia de una victoria", num("wins_near", r.wins_near))}
      </div>
      <label class="check"><input type="checkbox" name="x2_required" ${r.x2_required ? "checked" : ""} ${locked ? "disabled" : ""}>${drawnCheck} X2 obligatorio en cada categoría</label>
      <label class="check"><input type="checkbox" name="enforce_team_wins" ${r.enforce_team_wins ? "checked" : ""} ${locked ? "disabled" : ""}>${drawnCheck} Las victorias de cada constructor tienen que igualar la suma de sus pilotos</label>
      ${field("Desempates", `<textarea name="tiebreakers" maxlength="400" ${locked ? "disabled" : ""}>${esc(r.tiebreakers ?? "")}</textarea>`)}
      <label class="check"><input type="checkbox" name="locked" ${locked ? "checked disabled" : ""}>${drawnCheck} Bloquear el reglamento (no se puede deshacer)</label>
      <div id="rules-msg"></div>
      ${locked ? "" : `<div class="form-actions"><button class="btn btn-primary" type="submit">Guardar reglamento</button></div>`}
    </form>`);
    const form = $<HTMLFormElement>("#rules-form", el);
    if (!form) return;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(form);
      if (f.get("locked") === "on" && !confirm("¿Bloquear el reglamento? Después no se puede volver a editar.")) return;
      act(form.querySelector("button[type=submit]"), "#rules-msg", () =>
        call("admin", "save-rules", {
          season: y,
          position_exact: Number(f.get("position_exact")),
          position_near: Number(f.get("position_near")),
          wins_exact: Number(f.get("wins_exact")),
          wins_near: Number(f.get("wins_near")),
          x2_required: f.get("x2_required") === "on",
          enforce_team_wins: f.get("enforce_team_wins") === "on",
          tiebreakers: String(f.get("tiebreakers") ?? ""),
          locked: f.get("locked") === "on",
        }), "Reglamento guardado.");
    });
  }

  // ---------- 4. Participantes ----------
  function participantes(el: HTMLElement, d: SeasonData, y: number) {
    const name = (id: string) => d.profiles.get(id)?.display_name ?? id;
    const requests = s.enrollments.filter((e) => e.status === "pendiente");
    const rejected = s.enrollments.filter((e) => e.status === "rechazada");
    const list = confirmedList();
    const drafting = drafts();
    el.innerHTML = `<div id="part-msg" style="margin-bottom:12px"></div>
      ${panel("Para confirmar", `${requests.length} ${requests.length === 1 ? "predicción enviada" : "predicciones enviadas"}`, requests.length
        ? `<div class="list">${requests
            .map((e) => `<div class="list-row"><div class="grow">${identHtml(d.profiles.get(e.user_id))}<small>Envió su predicción el ${fmtDateTime(e.predictions_updated_at ?? e.created_at)}</small></div>
              <a class="btn btn-sm" href="participante.html?user=${e.user_id}">Ver predicción</a>
              <button class="btn btn-sm btn-primary" data-approve="${e.user_id}">Confirmar</button>
              <button class="btn btn-sm btn-danger" data-reject="${e.user_id}" data-name="${esc(name(e.user_id))}">Rechazar</button></div>`)
            .join("")}</div>`
        : empty("users", "Sin predicciones enviadas", "Cuando alguien termine su predicción y la envíe, aparece acá para que confirmes su participación."))}
      ${panel("Participantes", `${list.length} confirmados`, list.length
        ? `<div class="list">${list
            .map((e) => `<div class="list-row"><div class="grow">${identHtml(d.profiles.get(e.user_id))}<small>Confirmado ${fmtDateTime(e.confirmed_at)}${e.predictions_updated_at ? ` · guardó ${fmtDateTime(e.predictions_updated_at)}` : ""}</small></div>
              ${chip("Confirmada", "chip-green")}
              <a class="btn btn-sm" href="participante.html?user=${e.user_id}">Ver ficha</a>
              <button class="btn btn-sm btn-danger" data-rm="${e.user_id}" data-name="${esc(name(e.user_id))}">Remover</button></div>`)
            .join("")}</div>`
        : empty("users", "Sin participantes", "Cuando confirmes una participación, aparece acá."))}
      ${drafting.length ? panel("Armando", `${drafting.length} ${drafting.length === 1 ? "borrador" : "borradores"}`, `<p class="muted" style="margin-bottom:12px">Si alguien dejó la predicción armada y no la envió, podés sacar ese borrador. No queda en el prode y, si vuelve, empieza de nuevo.</p><div class="list">${drafting
        .map((e) => `<div class="list-row"><div class="grow">${identHtml(d.profiles.get(e.user_id))}<small>Sin enviar${e.predictions_updated_at ? ` · último movimiento ${fmtDateTime(e.predictions_updated_at)}` : ` · empezó ${fmtDateTime(e.created_at)}`}</small></div>${chip("Borrador")}<button class="btn btn-sm btn-danger" data-drop="${e.user_id}" data-name="${esc(name(e.user_id))}">Sacar</button></div>`)
        .join("")}</div>`) : ""}
      ${rejected.length ? panel("Historial", `${rejected.length} rechazadas`, `<div class="list">${rejected
        .map((e) => `<div class="list-row"><div class="grow">${identHtml(d.profiles.get(e.user_id))}<small>Rechazada ${fmtDateTime(e.reviewed_at)}${e.review_note ? ` · ${esc(e.review_note)}` : ""}</small></div>
          ${chip("Rechazada", "chip-red")}<button class="btn btn-sm" data-approve="${e.user_id}">Confirmar igual</button></div>`)
        .join("")}</div>`) : ""}`;

    $$<HTMLButtonElement>("[data-approve]", el).forEach((b) =>
      b.addEventListener("click", () => act(b, "#part-msg", () => call("admin", "review-participant", { season: y, user_id: b.dataset.approve, decision: "aprobar" }), "Participación confirmada.")),
    );
    $$<HTMLButtonElement>("[data-reject]", el).forEach((b) =>
      b.addEventListener("click", () => {
        const reason = prompt(`¿Por qué rechazás a ${b.dataset.name}? (mínimo 5 caracteres; lo va a ver el participante)`);
        if (reason === null) return;
        act(b, "#part-msg", () => call("admin", "review-participant", { season: y, user_id: b.dataset.reject, decision: "rechazar", reason }), "Participación rechazada.");
      }),
    );
    $$<HTMLButtonElement>("[data-rm]", el).forEach((b) =>
      b.addEventListener("click", () => {
        const reason = prompt(`¿Por qué removés a ${b.dataset.name}? (mínimo 5 caracteres; se borran su inscripción y sus predicciones)`);
        if (reason === null) return;
        act(b, "#part-msg", () => call("admin", "remove-participant", { season: y, user_id: b.dataset.rm, reason }), "Participante removido.");
      }),
    );
    $$<HTMLButtonElement>("[data-drop]", el).forEach((b) =>
      b.addEventListener("click", () => {
        if (!confirm(`¿Sacar el borrador de ${b.dataset.name}? Se borra lo que tenía armado. Si vuelve a entrar, puede empezar de nuevo.`)) return;
        act(b, "#part-msg", () => call("admin", "remove-participant", { season: y, user_id: b.dataset.drop, reason: "Borrador inactivo" }), "Borrador sacado.");
      }),
    );
  }
  // ---------- 5. Carreras ----------
  function finishesOf(result: RaceResult | undefined): { rows: Finish[]; partial: boolean } {
    const raw = result?.classification;
    if (Array.isArray(raw)) {
      const rows = raw.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const r = item as Record<string, unknown>;
        const driver = Number(r.driver_number);
        if (!Number.isInteger(driver)) return [];
        const pos = r.position == null ? null : Number(r.position);
        return [{
          position: pos != null && Number.isInteger(pos) ? pos : null,
          driver_number: driver,
          dnf: Boolean(r.dnf),
          dns: Boolean(r.dns),
          dsq: Boolean(r.dsq),
        }];
      });
      if (rows.length) return { rows, partial: false };
    }
    if (!result) return { rows: [], partial: false };
    return {
      partial: true,
      rows: [result.p1, result.p2, result.p3].map((driver_number, i) => ({ position: i + 1, driver_number, dnf: false, dns: false, dsq: false })),
    };
  }

  function carreras(el: HTMLElement, d: SeasonData) {
    const races = [...d.races].sort((a, b) => a.date_start.localeCompare(b.date_start) || a.session_key - b.session_key);
    if (!races.length) {
      el.innerHTML = `<div class="panel">${empty("calendar", "Calendario sin publicar", "Cuando se sincronice la temporada, las carreras aparecen acá con su orden de llegada.")}</div>`;
      return;
    }
    if (!races.some((r) => r.session_key === selectedRace)) {
      selectedRace = [...races].reverse().find((r) => r.status === "disputada")?.session_key ?? races[0].session_key;
    }
    const byKey = new Map(s.results.map((r) => [r.session_key, r]));
    const withResult = races.filter((r) => byKey.has(r.session_key)).length;
    const statusChip = (status: string) => status === "disputada" ? chip("Disputada", "chip-green") : status === "cancelada" ? chip("Cancelada", "chip-red") : chip("Programada");
    const race = races.find((r) => r.session_key === selectedRace) ?? races[0];
    const result = byKey.get(race.session_key);
    const { rows, partial } = finishesOf(result);
    const driverOf = (n: number) => d.drivers.find((x) => x.driver_number === n);
    const mark = (f: Finish) => (f.dsq ? "DSQ" : f.dns ? "DNS" : f.dnf ? "DNF" : "—");
    const detail = race.status === "cancelada"
      ? empty("flag", "Carrera cancelada", "Esta fecha no tiene resultado.")
      : !result
        ? empty("flag", "Sin resultado", "El orden de llegada aparece cuando la carrera se disputa y se sincroniza.")
        : `<div class="table-wrap"><table class="data"><thead><tr><th>Pos</th><th>Piloto</th><th>Estado</th></tr></thead><tbody>${rows
            .map((f) => {
              const drv = driverOf(f.driver_number);
              const c = colourOf(drv?.team_colour);
              return `<tr><td class="pos">${f.position ?? "—"}</td><td><span class="who">${flagMark(drv?.country_code, drv?.acronym)}<span class="team-bar" style="background:${c}"></span><span><b>${esc(drv?.full_name ?? `#${f.driver_number}`)}</b><small>#${f.driver_number}${drv?.team_name ? ` · ${esc(drv.team_name)}` : ""}</small></span></span></td><td>${mark(f)}</td></tr>`;
            })
            .join("")}</tbody></table></div>${partial ? `<p class="muted" style="margin-top:12px;font-size:13px">De esta carrera solo está guardado el podio. El orden completo queda en la próxima sincronización.</p>` : ""}${result?.manual ? `<p class="muted" style="margin-top:12px;font-size:13px">Este orden lo cargaste a mano. Cuando OpenF1 lo publique, la sincronización lo reemplaza.</p>` : ""}`;
    el.innerHTML = `<div class="grid-2">
      ${panel("Calendario", `${races.length} carreras · ${withResult} con resultado`, `<div class="list" style="max-height:70vh;overflow:auto">${races
        .map((r) => `<button type="button" class="list-row race-pick" data-race="${r.session_key}" ${r.session_key === race.session_key ? 'aria-current="true"' : ""}><div class="grow"><b>${r.round ? `R${r.round} · ` : ""}${esc(r.name)}</b><small>${esc(r.country ?? r.location)} · ${fmtDateTime(r.date_start)}</small></div>${statusChip(r.status)}</button>`)
        .join("")}</div>`)}
      ${panel(race.round ? `Ronda ${race.round}` : "Fecha", race.name, detail)}
    </div>`;
    $$<HTMLButtonElement>("[data-race]", el).forEach((b) =>
      b.addEventListener("click", () => {
        selectedRace = Number(b.dataset.race);
        render();
      }),
    );
  }

  // ---------- 6. Grilla ----------
  function grilla(el: HTMLElement, d: SeasonData, y: number) {
    el.innerHTML = `<div id="grid-msg" style="margin-bottom:12px"></div><div class="grid-2">
      ${panel("Constructores", `${d.teams.length} equipos`, `<form id="team-form" class="form-grid" novalidate>
          <div class="form-grid cols-2">${field("Nombre", `<input type="text" name="name" maxlength="60" required>`)}${field("Color", `<input type="color" name="colour" value="#8A8F98">`)}</div>
          <div class="form-actions" style="margin-top:0"><button class="btn btn-primary btn-sm" type="submit">Agregar constructor</button></div>
        </form>
        <div class="list" style="margin-top:14px">${d.teams
          .map((t) => `<div class="list-row">${crestMark(t.name)}<span class="team-bar" style="background:${colourOf(t.colour)}"></span><div class="grow"><b>${esc(t.name)}</b><small>${d.drivers.filter((x) => x.team_name === t.name).map((x) => x.acronym).join(" · ") || "Sin pilotos"}</small></div><button class="btn btn-sm btn-danger" data-del-team="${esc(t.name)}">Eliminar</button></div>`)
          .join("")}</div>`)}
      ${panel("Pilotos", `${d.drivers.length} pilotos`, `<form id="driver-form" class="form-grid" novalidate>
          <div class="form-grid cols-2">${field("Nombre", `<input type="text" name="first_name" maxlength="40">`)}${field("Apellido", `<input type="text" name="last_name" maxlength="40">`)}</div>
          <div class="form-grid cols-3">${field("Sigla", `<input type="text" name="acronym" maxlength="3" style="text-transform:uppercase">`)}${field("Número", `<input type="number" name="number" min="0" max="99">`)}${field("Color", `<input type="color" name="colour" value="#8A8F98">`)}</div>
          ${field("Escudería", `<select name="team">${d.teams.map((t) => `<option>${esc(t.name)}</option>`).join("")}</select>`)}
          <div class="form-actions" style="margin-top:0"><button class="btn btn-primary btn-sm" type="submit" ${d.teams.length ? "" : "disabled"}>Agregar piloto</button></div>
        </form>
        <div class="list" style="margin-top:14px">${d.drivers
          .map((x) => `<div class="list-row">${flagMark(x.country_code, x.acronym)}<span class="team-bar" style="background:${colourOf(x.team_colour)}"></span><div class="grow"><b>#${x.driver_number} ${esc(x.full_name)}</b><small>${esc(x.acronym)} · ${esc(x.team_name ?? "Sin equipo")}</small></div><button class="btn btn-sm btn-danger" data-del-driver="${x.driver_number}">Eliminar</button></div>`)
          .join("")}</div>`)}
    </div>`;
    const grid = (body: Record<string, unknown>, btn: HTMLButtonElement | null, ok: string) => act(btn, "#grid-msg", () => call("admin", "manage-grid", { season: y, ...body }), ok);
    const tf = $<HTMLFormElement>("#team-form", el);
    tf?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(tf);
      grid({ op: "add-team", name: f.get("name"), colour: f.get("colour") }, tf.querySelector("button"), "Constructor cargado.");
    });
    const df = $<HTMLFormElement>("#driver-form", el);
    df?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(df);
      grid(
        { op: "add-driver", first_name: f.get("first_name"), last_name: f.get("last_name"), acronym: String(f.get("acronym") ?? "").toUpperCase(), number: Number(f.get("number")), team: f.get("team"), colour: f.get("colour") === "#8a8f98" ? null : f.get("colour") },
        df.querySelector("button"),
        "Piloto cargado.",
      );
    });
    $$<HTMLButtonElement>("[data-del-team]", el).forEach((b) =>
      b.addEventListener("click", () => confirm(`¿Eliminar ${b.dataset.delTeam}?`) && grid({ op: "delete-team", name: b.dataset.delTeam }, b, "Constructor eliminado.")),
    );
    $$<HTMLButtonElement>("[data-del-driver]", el).forEach((b) =>
      b.addEventListener("click", () => confirm(`¿Eliminar al piloto #${b.dataset.delDriver}?`) && grid({ op: "delete-driver", number: Number(b.dataset.delDriver) }, b, "Piloto eliminado.")),
    );
  }

  function lastRaceEditor(d: SeasonData): string {
    const last = [...d.races].filter((r) => r.status !== "cancelada" && r.round != null).sort((a, b) => (b.round ?? 0) - (a.round ?? 0))[0];
    if (!last || !d.drivers.length) {
      return panel("Última carrera", "Resultado manual", empty("flag", "Todavía no hay carrera", "Cuando el calendario y la grilla estén cargados vas a poder anotar cómo terminó la última fecha."));
    }
    const result = s.results.find((r) => r.session_key === last.session_key);
    if (result && !result.manual) {
      return panel(last.round ? `Ronda ${last.round}` : "Última carrera", last.name, `<p class="muted">Esta carrera ya tiene el resultado de OpenF1. No hace falta cargarla a mano.</p>`);
    }
    const manual = Boolean(result?.manual);
    const saved = new Map(finishesOf(result).rows.map((f) => [f.driver_number, f]));
    const drivers = [...d.drivers].sort((a, b) => (saved.get(a.driver_number)?.position ?? 999) - (saved.get(b.driver_number)?.position ?? 999) || a.full_name.localeCompare(b.full_name));
    const needsBase = !d.standings.length && (last.round ?? 0) > 1;
    const statusOf = (f: Finish | undefined) => (f?.dsq ? "dsq" : f?.dns ? "dns" : f?.dnf ? "dnf" : "ok");
    const options = (current: string) =>
      ([["ok", "Llegó"], ["dnf", "DNF"], ["dns", "DNS"], ["dsq", "DSQ"]] as const)
        .map(([value, label]) => `<option value="${value}" ${value === current ? "selected" : ""}>${label}</option>`)
        .join("");
    return panel(last.round ? `Ronda ${last.round}` : "Última carrera", last.name, `<form id="last-race-form" class="form-grid" novalidate>
      ${manual ? `<div class="alert alert-gold">Este resultado no lo pisa la sincronización. El campeonato ya suma los puntos y la victoria de esta carrera. Cuando OpenF1 publique la tabla, soltala.</div>` : `<p class="muted">Anotá cómo terminó la última carrera. Se suman los puntos (25, 18, 15…) y la victoria al campeonato que ya está guardado. No incluye la sprint.</p>`}
      ${needsBase ? `<div class="alert alert-error">Primero tiene que estar el campeonato de las carreras anteriores. Sincronizá y, cuando OpenF1 haya publicado todo menos esta fecha, cargala acá.</div>` : ""}
      <div class="table-wrap"><table class="data"><thead><tr><th>Piloto</th><th>Pos</th><th>Estado</th></tr></thead><tbody>${drivers
        .map((drv) => {
          const cur = saved.get(drv.driver_number);
          const status = statusOf(cur);
          return `<tr><td><span class="who">${flagMark(drv.country_code, drv.acronym)}<span class="team-bar" style="background:${colourOf(drv.team_colour)}"></span><span><b>${esc(drv.full_name)}</b><small>#${drv.driver_number}${drv.team_name ? ` · ${esc(drv.team_name)}` : ""}</small></span></span></td><td><input data-driver="${drv.driver_number}" data-field="position" type="number" min="1" max="${drivers.length}" value="${status === "ok" && cur?.position ? cur.position : ""}" style="width:76px" ${status === "ok" ? "" : "disabled"}></td><td><select data-driver="${drv.driver_number}" data-field="status" style="width:110px">${options(cur ? status : "ok")}</select></td></tr>`;
        })
        .join("")}</tbody></table></div>
      <div id="standing-msg"></div>
      <div class="form-actions" style="margin-top:0"><button class="btn btn-primary" type="submit" ${needsBase ? "disabled" : ""}>Guardar resultado</button>${manual ? `<button class="btn" type="button" id="release-standings">Volver a la API</button>` : ""}</div>
    </form>`);
  }

  // ---------- 6. Sincronización ----------
  function sync(el: HTMLElement, d: SeasonData, y: number) {
    el.innerHTML = `<div class="grid-2">
      ${panel("OpenF1", "Sincronización", `${syncPanel(d.sync)}<div id="sync-msg" style="margin-top:12px"></div>
        <div class="form-actions"><button class="btn btn-primary" id="do-sync">Sincronizar ahora</button><button class="btn" id="do-recompute">Recalcular clasificación</button></div>`)}
      ${panel("Excepcional", "Corrección de resultados", `<form id="fix-form" class="form-grid" novalidate>
          <div class="form-grid cols-2">
            ${field("Categoría", `<select name="kind" id="fix-kind"><option value="driver">Piloto</option><option value="team">Constructor</option></select>`)}
            ${field("Entidad", `<select name="entry" id="fix-entry"></select>`)}
            ${field("Posición", `<input type="number" name="position" min="1" max="40">`)}
            ${field("Victorias", `<input type="number" name="wins" min="0" max="40">`)}
          </div>
          ${field("Justificación", `<textarea name="reason" maxlength="500" placeholder="Mínimo 5 caracteres"></textarea>`)}
          <div id="fix-msg"></div>
          <div class="form-actions" style="margin-top:0"><button class="btn btn-gold" type="submit">Aplicar corrección</button></div>
        </form>
        ${s.corrections.length ? `<div class="list" style="margin-top:14px">${s.corrections.map((c) => `<div class="list-row"><div class="grow"><b>${c.kind === "driver" ? "Piloto" : "Constructor"} ${esc(c.kind === "driver" ? d.drivers.find((x) => String(x.driver_number) === c.entry)?.full_name ?? c.entry : c.entry)}</b><small>P${c.position ?? "—"} · ${c.wins ?? "—"} victorias · ${esc(c.reason)} · ${fmtDateTime(c.created_at)}</small></div></div>`).join("")}</div>` : ""}`)}
    </div>
    <section class="block">${lastRaceEditor(d)}</section>
    <section class="block">${panel("Auditoría", "Registro de actividad", s.audit.length ? `<div class="list log">${s.audit
      .map((a) => `<div class="list-row"><div class="grow"><b>${esc(a.action.replace(/_/g, " "))}</b><small>${esc(a.details ?? "")}</small></div><small>${esc(a.actor_email ?? "cron")} · ${fmtDateTime(a.created_at)}</small></div>`)
      .join("")}</div>` : empty("book", "Sin actividad", "Cada acción del panel y de los participantes queda registrada acá."))}</section>`;

    const fillEntries = () => {
      const kind = $<HTMLSelectElement>("#fix-kind", el);
      const entry = $("#fix-entry", el);
      if (!kind || !entry) return;
      const opts = kind.value === "driver" ? d.drivers.map((x) => [String(x.driver_number), `#${x.driver_number} ${x.full_name}`]) : d.teams.map((t) => [t.name, t.name]);
      entry.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
    };
    fillEntries();
    $("#fix-kind", el)?.addEventListener("change", fillEntries);

    $<HTMLButtonElement>("#do-sync", el)?.addEventListener("click", (e) =>
      act(e.currentTarget as HTMLButtonElement, "#sync-msg", async () => {
        const r = await call<{ note?: string }>("sync", "sync-season", { season: y });
        if (r?.note) toast(r.note);
      }, "Sincronización completa."),
    );
    $<HTMLButtonElement>("#do-recompute", el)?.addEventListener("click", (e) =>
      act(e.currentTarget as HTMLButtonElement, "#sync-msg", () => call("sync", "recompute-season", { season: y }), "Clasificación recalculada."),
    );
    $<HTMLButtonElement>("#release-standings", el)?.addEventListener("click", (e) => {
      if (!confirm("¿Soltar la carga manual? La próxima sincronización va a reemplazar el campeonato con lo que publique OpenF1. El orden de la carrera se mantiene hasta que la API lo publique.")) return;
      act(e.currentTarget as HTMLButtonElement, "#standing-msg", () => call("admin", "release-standings", { season: y }), "Listo. La próxima sincronización usa la API.");
    });
    const sf = $<HTMLFormElement>("#last-race-form", el);
    sf?.querySelectorAll<HTMLSelectElement>("select[data-field=status]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const pos = sf.querySelector<HTMLInputElement>(`input[data-driver="${sel.dataset.driver}"][data-field=position]`);
        if (!pos) return;
        const racing = sel.value === "ok";
        pos.disabled = !racing;
        if (!racing) pos.value = "";
      });
    });
    sf?.addEventListener("submit", (e) => {
      e.preventDefault();
      const last = [...d.races].filter((r) => r.status !== "cancelada" && r.round != null).sort((a, b) => (b.round ?? 0) - (a.round ?? 0))[0];
      const finishes = [...sf.querySelectorAll<HTMLSelectElement>("select[data-field=status]")].map((sel) => {
        const driver = Number(sel.dataset.driver);
        const retired = sel.value !== "ok";
        const pos = sf.querySelector<HTMLInputElement>(`input[data-driver="${sel.dataset.driver}"][data-field=position]`);
        return { driver_number: driver, position: retired || !pos?.value ? null : Number(pos.value), dnf: sel.value === "dnf", dns: sel.value === "dns", dsq: sel.value === "dsq" };
      });
      act(sf.querySelector("button[type=submit]"), "#standing-msg", () => call("admin", "save-last-race", { season: y, session_key: last.session_key, finishes }), "Resultado guardado. El campeonato y el prode ya se actualizaron.");
    });
    const ff = $<HTMLFormElement>("#fix-form", el);
    ff?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(ff);
      act(ff.querySelector("button[type=submit]"), "#fix-msg", () =>
        call("admin", "correct-standing", { season: y, kind: f.get("kind"), entry: f.get("entry"), position: Number(f.get("position")), wins: Number(f.get("wins")), reason: f.get("reason") }),
        "Corrección aplicada.");
    });
  }

  render();
}

mount(
  <Boot active="admin" requireAuth>
    {(me) => <DomPage run={(main) => page(me, main)} />}
  </Boot>,
);
