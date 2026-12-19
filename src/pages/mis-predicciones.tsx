import {
  rankingRows,
  teamWinsFromDrivers,
  validatePrediction,
  type Category,
  type Prediction,
  type Ranking,
  type ValidationContext,
} from "../../supabase/functions/_shared/scoring.ts";
import { closeAt, driverLabel, getSeason, isOpen, loadPredictions, loadSeason, teamColour, validRaces, type Profile, type SeasonData } from "../lib/data";
import { crestMark, flagMark } from "../lib/identity";
import { icon } from "../lib/icons";
import { DomPage } from "../react/dom-page";
import { Boot, mount } from "../react/layout";
import { AppError, call, must, sb } from "../lib/sb";
import { $, $$, chip, countdown, empty, errorBox, esc, fmtDateTime, pageHead, setBusy, toast } from "../lib/ui";

interface Enrollment {
  status: "pendiente" | "borrador" | "confirmada" | "rechazada";
  confirmed_at: string | null;
  review_note: string | null;
}

const DEBOUNCE_MS = 1100;

/** Deja el orden con exactamente las entradas de la grilla actual (agrega las nuevas al final) */
function normalize(r: Ranking | undefined, ids: string[]): Ranking {
  const valid = new Set(ids);
  const order = (r?.order ?? []).filter((x) => valid.has(x));
  for (const id of ids) if (!order.includes(id)) order.push(id);
  const wins: Record<string, number> = {};
  for (const id of order) wins[id] = Math.max(0, Math.floor(Number(r?.wins?.[id]) || 0));
  return { order, wins, x2: r?.x2 && valid.has(r.x2) ? r.x2 : null };
}

async function page(me: Profile | null, main: HTMLElement) {
    const user = me!;
    const season = await getSeason();
    if (!season) {
      main.innerHTML = pageHead("Tu prode", "Mis predicciones") + empty("calendar", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, tus predicciones van a aparecer acá.");
      return;
    }
    const d: SeasonData = await loadSeason(season);
    const enrollment = must(await sb.from("enrollments").select("status, confirmed_at, review_note").eq("season", season.year).eq("user_id", user.id).maybeSingle()) as Enrollment | null;
    const open = isOpen(d);

    const ctx: ValidationContext = {
      driverIds: d.drivers.map((x) => String(x.driver_number)),
      teamIds: d.teams.map((t) => t.name),
      driverTeam: Object.fromEntries(d.drivers.map((x) => [String(x.driver_number), x.team_name])),
      raceCount: validRaces(d.races).length,
      rules: d.rules,
    };

    const status: Enrollment["status"] = enrollment?.status ?? "borrador";
    const STATUS_CHIP: Record<Enrollment["status"], string> = {
      pendiente: chip("Enviada · esperando confirmación", "chip-gold", true),
      borrador: chip("Borrador", "", true),
      confirmada: chip(`Participación confirmada · ${fmtDateTime(enrollment?.confirmed_at)}`, "chip-green", true),
      rechazada: chip("Participación rechazada", "chip-red", true),
    };
    const statusLine = enrollment ? STATUS_CHIP[enrollment.status] : STATUS_CHIP.borrador;
    const head = (right: string) => pageHead(esc(season.name), "Mis predicciones", statusLine, right);

    if (status === "rechazada") {
      main.innerHTML = head("") + `<div class="panel">${empty("lock", "Participación rechazada", "Un administrador rechazó tu participación en esta temporada. Si creés que es un error, hablá con el organizador.")}${
        enrollment?.review_note ? `<p class="muted" style="text-align:center">Motivo: ${esc(enrollment.review_note)}</p>` : ""
      }</div>`;
      return;
    }
    if (!enrollment && !open) {
      main.innerHTML = head(chip("Predicciones cerradas")) + `<div class="panel">${empty("lock", "Inscripciones cerradas", "Las inscripciones están cerradas.")}</div>`;
      return;
    }
    if (!ctx.driverIds.length || !ctx.teamIds.length) {
      main.innerHTML = head(open ? "" : chip("Predicciones cerradas")) + `<div class="panel">${empty("users", "La grilla todavía no está cargada", "El administrador tiene que sincronizar o cargar pilotos y constructores para habilitar las predicciones.")}</div>`;
      return;
    }

    const [saved] = await loadPredictions(season.year, user.id);
    const pred: Prediction = { drivers: normalize(saved?.drivers, ctx.driverIds), teams: normalize(saved?.teams, ctx.teamIds) };
    const teamWinsLocked = d.rules.enforce_team_wins;
    const syncTeamWins = () => {
      if (!teamWinsLocked) return;
      const w = teamWinsFromDrivers(pred.drivers, ctx.driverTeam);
      for (const t of pred.teams.order) pred.teams.wins[t] = w[t] ?? 0;
    };
    syncTeamWins();

    const editable = open && status !== "pendiente";
    let tab: Category = "drivers";
    let version = 0;
    let savedVersion = 0;
    let saving: Promise<void> | null = null;
    let timer = 0;
    let lastSavedAt = saved?.updated_at ?? null;
    let saveError: unknown = null;

    main.innerHTML = `${head(`<div id="save-state"></div>`)}
      ${open ? `<div class="panel" style="margin-bottom:16px"><span class="eyebrow">Cierre de inscripciones · Hora ARG</span><div id="cd"></div></div>` : ""}
      <div class="progress-list" id="progress"></div>
      <section class="block">
        <div class="tabs" role="tablist">
          <button role="tab" data-tab="drivers" aria-selected="true">Pilotos</button>
          <button role="tab" data-tab="teams" aria-selected="false">Constructores</button>
        </div>
        ${editable ? `<p class="muted" style="margin:-4px 0 12px;font-size:13px">Arrastrá el agarre para ordenar, escribí las victorias o usá − / +, y tocá X2 en tu apuesta fuerte. Se guarda solo.</p>` : ""}
        <div class="board" id="board"></div>
      </section>
      <section class="block panel" id="validation"></section>`;
    if (open) countdown($("#cd")!, closeAt(d), true);

    // ---------- estado de guardado ----------
    const renderSaveState = () => {
      const el = $("#save-state")!;
      if (!open) {
        el.innerHTML = chip("Predicciones cerradas", "", true);
        return;
      }
      if (status === "pendiente") {
        el.innerHTML = lastSavedAt ? `<span class="save-state saved" role="status"><i class="dot"></i>Enviada ${fmtDateTime(lastSavedAt)}</span>` : chip("Enviada", "chip-gold", true);
        return;
      }
      const cls = saving ? "saving" : saveError ? "error" : version === savedVersion && lastSavedAt ? "saved" : "";
      const text = saving ? "Guardando…" : saveError ? "Sin guardar" : version === savedVersion && lastSavedAt ? `Guardado ${fmtDateTime(lastSavedAt)}` : "Sin guardar";
      el.innerHTML = `<span class="save-state ${cls}" role="status"><i class="dot"></i>${text}</span>`;
    };

    const save = async (): Promise<void> => {
      if (saving) return saving;
      const target = version;
      saving = (async () => {
        try {
          const res = await call<{ savedAt: string }>("prode", "save-predictions", { season: season.year, drivers: pred.drivers, teams: pred.teams });
          savedVersion = Math.max(savedVersion, target);
          lastSavedAt = res.savedAt;
          saveError = null;
        } catch (e) {
          saveError = e;
          toast(e instanceof Error ? e.message : "No se pudo guardar.", true);
        }
      })();
      renderSaveState();
      await saving;
      saving = null;
      if (version > target) {
        saveError = null;
        schedule();
      }
      renderSaveState();
      renderValidation();
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = window.setTimeout(save, DEBOUNCE_MS);
    };
    const changed = () => {
      version++;
      saveError = null;
      syncTeamWins();
      renderAll();
      schedule();
    };
    window.addEventListener("beforeunload", (e) => {
      if (version > savedVersion) e.preventDefault();
    });

    // ---------- progreso ----------
    const renderProgress = () => {
      const bar = (label: string, value: number, total: number, extra = "") => {
        const cls = value === total ? "ok" : value > total ? "over" : "";
        return `<div class="progress ${cls}"><div class="top"><span>${label}</span><b>${value}/${total}${extra}</b></div><div class="track"><div class="fill" style="width:${total ? Math.min(100, (value / total) * 100) : 0}%"></div></div></div>`;
      };
      const sum = (r: Ranking) => r.order.reduce((a, id) => a + (r.wins[id] ?? 0), 0);
      const left = (s: number) => (s < ctx.raceCount ? ` · faltan ${ctx.raceCount - s}` : s > ctx.raceCount ? ` · sobran ${s - ctx.raceCount}` : "");
      const dw = sum(pred.drivers);
      const tw = sum(pred.teams);
      $("#progress")!.innerHTML =
        bar("Pilotos ordenados", pred.drivers.order.length, ctx.driverIds.length) +
        bar("Victorias pilotos", dw, ctx.raceCount, left(dw)) +
        bar("Victorias equipos", tw, ctx.raceCount, left(tw));
    };

    // ---------- tablero ----------
    const renderBoard = () => {
      const r = pred[tab];
      const readonlyWins = tab === "teams" && teamWinsLocked;
      $("#board")!.innerHTML = rankingRows(r)
        .map((row, i) => {
          const drv = d.drivers.find((x) => String(x.driver_number) === row.ref);
          const label = tab === "drivers" ? driverLabel(d.drivers, row.ref) : { name: row.ref, team: null, colour: teamColour(d.teams, row.ref), short: "" };
          const mark = tab === "drivers" ? flagMark(drv?.country_code, drv?.acronym) : crestMark(row.ref);
          const sub = tab === "drivers" ? `#${row.ref} · ${label.team ?? "Sin equipo"}` : `${d.drivers.filter((x) => x.team_name === row.ref).map((x) => x.acronym).join(" · ") || "Sin pilotos"}`;
          const id = esc(row.ref);
          const winsField = readonlyWins
            ? `<output>${row.wins}</output>`
            : `<input class="wins-input" draggable="false" inputmode="numeric" enterkeyhint="done" autocomplete="off" maxlength="3" value="${row.wins}" data-id="${id}" aria-label="Victorias de ${esc(label.name)}">`;
          const ctl = editable
            ? `<span class="stepper-label">Vict.</span>
              <span class="stepper ${readonlyWins ? "readonly" : ""}" ${readonlyWins ? 'title="Se calcula con las victorias de sus pilotos"' : ""}>
                ${readonlyWins ? "" : `<button data-act="minus" data-id="${id}" aria-label="Restar una victoria a ${esc(label.name)}" ${row.wins <= 0 ? "disabled" : ""}>−</button>`}
                ${winsField}
                ${readonlyWins ? "" : `<button data-act="plus" data-id="${id}" aria-label="Sumar una victoria a ${esc(label.name)}" ${row.wins >= ctx.raceCount ? "disabled" : ""}>+</button>`}
              </span>
              <button class="x2-btn" data-act="x2" data-id="${id}" aria-pressed="${row.x2}" aria-label="X2 en ${esc(label.name)}">X2</button>`
            : `<span class="stepper-label">Vict.</span><span class="stepper readonly"><output>${row.wins}</output></span>${row.x2 ? '<span class="x2-tag">X2</span>' : ""}`;
          const moves = editable
            ? `<span class="moves"><button class="icon-btn" data-act="up" data-id="${id}" aria-label="Subir a ${esc(label.name)}" ${i === 0 ? "disabled" : ""}>${icon.up}</button>
               <button class="icon-btn" data-act="down" data-id="${id}" aria-label="Bajar a ${esc(label.name)}" ${i === r.order.length - 1 ? "disabled" : ""}>${icon.down}</button></span>`
            : "";
          const grip = editable ? `<span class="handle" aria-hidden="true">${icon.grip}</span>` : "";
          const actions = editable ? `<div class="board-actions"><span class="ctl">${ctl}</span>${moves}</div>` : `<span class="ctl">${ctl}</span>`;
          return `<div class="board-row${editable ? " editable" : ""}" data-id="${id}" ${editable ? 'draggable="true"' : ""}>
            <span class="who-line"><span class="pos">${row.position}</span><span class="mark">${mark}</span><span class="team-bar" style="background:${label.colour}"></span>
            <span class="name"><b>${esc(label.name)}</b><small>${esc(sub)}</small></span></span>
            ${grip}${actions}</div>`;
        })
        .join("");
    };

    // ---------- validación ----------
    const renderValidation = () => {
      const errors = validatePrediction(pred, ctx);
      const confirmed = status === "confirmada";
      const awaiting = status === "pendiente";
      const pending = version > savedVersion || Boolean(saving);
      $("#validation")!.innerHTML = `<div class="panel-head"><div><span class="eyebrow">Antes de enviar</span><h2>Validación</h2></div></div>
        ${awaiting ? `<div class="alert alert-gold" style="margin-bottom:12px">Tu predicción ya fue enviada. Un administrador tiene que confirmar tu participación. Hasta entonces no se puede modificar.</div>` : ""}
        ${
          errors.length
            ? `<div class="alert alert-error"><b>Para enviar te falta:</b><ul>${errors.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`
            : `<div class="alert alert-ok">${awaiting ? "La predicción enviada está completa." : "Todo listo: la grilla está completa, las victorias suman el calendario y hay un solo X2 por categoría."}</div>`
        }
        ${
          editable && !confirmed
            ? `<div class="form-actions"><button class="btn btn-primary" id="review" ${errors.length || saveError ? "disabled" : ""}>Enviar para confirmar participación</button>${pending ? '<span class="muted" style="font-size:13px">Se guarda antes de enviar.</span>' : ""}</div>`
            : ""
        }
        ${confirmed && editable ? `<p class="muted" style="margin-top:12px;font-size:13px">Tu participación ya está confirmada. Podés seguir ajustando hasta el cierre: los cambios se guardan solo si la predicción sigue siendo válida.</p>` : ""}`;
      $("#review")?.addEventListener("click", openReview);
    };

    const renderAll = () => {
      renderProgress();
      renderBoard();
      renderValidation();
      renderSaveState();
    };

    // ---------- interacción ----------
    const move = (id: string, to: number) => {
      const order = pred[tab].order;
      const from = order.indexOf(id);
      if (from < 0 || to < 0 || to >= order.length || from === to) return;
      order.splice(to, 0, ...order.splice(from, 1));
      changed();
    };

    const commitWins = (input: HTMLInputElement) => {
      if (!editable || (tab === "teams" && teamWinsLocked)) return;
      const id = input.dataset.id;
      if (!id || !(id in pred[tab].wins)) return;
      const n = Math.min(ctx.raceCount, Math.max(0, Math.floor(Number(input.value.replace(/\D/g, "")) || 0)));
      input.value = String(n);
      if ((pred[tab].wins[id] ?? 0) === n) return;
      pred[tab].wins[id] = n;
      version++;
      saveError = null;
      syncTeamWins();
      schedule();
      window.setTimeout(() => {
        renderProgress();
        renderValidation();
        renderSaveState();
      }, 0);
    };

    $("#board")!.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
      if (!btn || !editable) return;
      const id = btn.dataset.id!;
      const r = pred[tab];
      const act = btn.dataset.act;
      if (act === "up") move(id, r.order.indexOf(id) - 1);
      else if (act === "down") move(id, r.order.indexOf(id) + 1);
      else if (act === "plus" || act === "minus") {
        r.wins[id] = Math.min(ctx.raceCount, Math.max(0, (r.wins[id] ?? 0) + (act === "plus" ? 1 : -1)));
        changed();
      } else if (act === "x2") {
        r.x2 = r.x2 === id ? null : id;
        changed();
      }
      $<HTMLButtonElement>(`#board button[data-act="${act}"][data-id="${CSS.escape(id)}"]`)?.focus();
    });

    let dragId: string | null = null;
    const board = $("#board")!;
    board.addEventListener("input", (e) => {
      const input = (e.target as HTMLElement).closest<HTMLInputElement>("input.wins-input");
      if (!input) return;
      const clean = input.value.replace(/\D/g, "").slice(0, 3);
      if (input.value !== clean) input.value = clean;
    });
    board.addEventListener("change", (e) => {
      const input = (e.target as HTMLElement).closest<HTMLInputElement>("input.wins-input");
      if (input) commitWins(input);
    });
    board.addEventListener("keydown", (e) => {
      const input = (e.target as HTMLElement).closest<HTMLInputElement>("input.wins-input");
      if (!input || e.key !== "Enter") return;
      e.preventDefault();
      input.blur();
    });

    type PointerDrag = { id: string; pointerId: number; from: number; y: number };
    let pointerDrag: PointerDrag | null = null;
    let scrollDir = 0;
    let scrollRaf = 0;

    const rowIndex = (id: string) => [...board.querySelectorAll<HTMLElement>(".board-row")].findIndex((row) => row.dataset.id === id);
    const paintPositions = () => {
      board.querySelectorAll<HTMLElement>(".board-row").forEach((row, i) => {
        const pos = row.querySelector(".pos");
        if (pos) pos.textContent = String(i + 1);
      });
    };
    const placeRow = (clientY: number) => {
      const dragging = board.querySelector<HTMLElement>(".board-row.dragging");
      if (!dragging) return;
      const rows = [...board.querySelectorAll<HTMLElement>(".board-row")].filter((row) => row !== dragging);
      if (!rows.length) return;
      const before = rows.find((row) => {
        const box = row.getBoundingClientRect();
        return clientY < box.top + box.height / 2;
      });
      if (before) before.before(dragging);
      else rows[rows.length - 1].after(dragging);
      paintPositions();
      const handle = dragging.querySelector<HTMLElement>(".handle");
      if (handle && pointerDrag && !handle.hasPointerCapture(pointerDrag.pointerId)) handle.setPointerCapture(pointerDrag.pointerId);
    };
    const tickScroll = () => {
      if (!pointerDrag) return;
      if (scrollDir) {
        window.scrollBy(0, scrollDir);
        placeRow(pointerDrag.y);
      }
      scrollRaf = requestAnimationFrame(tickScroll);
    };
    const endPointer = (commit: boolean) => {
      if (!pointerDrag) return;
      const { id, from } = pointerDrag;
      pointerDrag = null;
      scrollDir = 0;
      cancelAnimationFrame(scrollRaf);
      document.body.classList.remove("is-reordering");
      const to = rowIndex(id);
      if (!commit || to < 0 || to === from) {
        renderBoard();
        return;
      }
      move(id, to);
    };

    board.addEventListener("pointerdown", (e) => {
      if (!editable || e.button !== 0 || pointerDrag) return;
      const handle = (e.target as HTMLElement).closest<HTMLElement>(".handle");
      const row = handle?.closest<HTMLElement>(".board-row");
      const id = row?.dataset.id;
      if (!handle || !row || !id) return;
      e.preventDefault();
      pointerDrag = { id, pointerId: e.pointerId, from: pred[tab].order.indexOf(id), y: e.clientY };
      row.classList.add("dragging");
      document.body.classList.add("is-reordering");
      handle.setPointerCapture(e.pointerId);
      scrollRaf = requestAnimationFrame(tickScroll);
    });
    board.addEventListener("pointermove", (e) => {
      if (!pointerDrag || e.pointerId !== pointerDrag.pointerId) return;
      pointerDrag.y = e.clientY;
      const edge = 88;
      if (e.clientY < edge) scrollDir = -14;
      else if (e.clientY > window.innerHeight - 120) scrollDir = 14;
      else scrollDir = 0;
      placeRow(e.clientY);
    });
    board.addEventListener("pointerup", (e) => {
      if (!pointerDrag || e.pointerId !== pointerDrag.pointerId) return;
      endPointer(true);
    });
    board.addEventListener("pointercancel", (e) => {
      if (!pointerDrag || e.pointerId !== pointerDrag.pointerId) return;
      endPointer(false);
    });

    board.addEventListener("dragstart", (e) => {
      const origin = e.target as HTMLElement;
      if (origin.closest(".handle, input, button")) {
        e.preventDefault();
        return;
      }
      const row = origin.closest<HTMLElement>(".board-row");
      if (!row) return;
      dragId = row.dataset.id!;
      row.classList.add("dragging");
      e.dataTransfer?.setData("text/plain", dragId);
    });
    board.addEventListener("dragover", (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>(".board-row");
      if (!row || !dragId) return;
      e.preventDefault();
      $$(".board-row.drop-target").forEach((x) => x.classList.remove("drop-target"));
      row.classList.add("drop-target");
    });
    board.addEventListener("drop", (e) => {
      e.preventDefault();
      const row = (e.target as HTMLElement).closest<HTMLElement>(".board-row");
      if (row && dragId) move(dragId, pred[tab].order.indexOf(row.dataset.id!));
      dragId = null;
    });
    board.addEventListener("dragend", () => {
      dragId = null;
      if (pointerDrag) return;
      $$(".board-row").forEach((x) => x.classList.remove("dragging", "drop-target"));
    });

    $$<HTMLButtonElement>(".tabs button").forEach((b) =>
      b.addEventListener("click", () => {
        tab = b.dataset.tab as Category;
        $$(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
        renderBoard();
      }),
    );

    // ---------- confirmación ----------
    function summary(c: Category): string {
      return `<ol>${rankingRows(pred[c])
        .map((row) => {
          const drv = d.drivers.find((x) => String(x.driver_number) === row.ref);
          const name = c === "drivers" ? driverLabel(d.drivers, row.ref).name : row.ref;
          const mark = c === "drivers" ? flagMark(drv?.country_code, drv?.acronym) : crestMark(row.ref);
          return `<li><span class="p">${row.position}</span>${mark}${esc(name)}${row.x2 ? ' <span class="x2-tag">X2</span>' : ""}<span class="w">${row.wins} vict.</span></li>`;
        })
        .join("")}</ol>`;
    }

    function openReview() {
      const back = document.createElement("div");
      back.className = "modal-back";
      back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-title">
        <span class="eyebrow">${esc(season!.name)}</span><h2 id="m-title">Enviar tu predicción</h2>
        <p class="muted" style="margin-bottom:14px">Revisá tu predicción completa. Al enviarla, un administrador confirma tu participación. Hasta que la confirme no vas a poder modificarla.</p>
        <div class="summary-cols"><div><h3 style="font-size:20px;margin-bottom:8px">Pilotos</h3>${summary("drivers")}</div><div><h3 style="font-size:20px;margin-bottom:8px">Constructores</h3>${summary("teams")}</div></div>
        <div id="m-msg" style="margin-top:14px"></div>
        <div class="form-actions"><button class="btn" id="m-cancel">Volver</button><button class="btn btn-primary" id="m-ok">Enviar predicción</button></div>
      </div>`;
      document.body.append(back);
      const close = () => {
        back.remove();
        document.removeEventListener("keydown", onKey);
      };
      const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
      document.addEventListener("keydown", onKey);
      back.addEventListener("click", (e) => e.target === back && close());
      $("#m-cancel", back)!.addEventListener("click", close);
      $<HTMLButtonElement>("#m-ok", back)!.focus();
      $<HTMLButtonElement>("#m-ok", back)!.addEventListener("click", async (e) => {
        const btn = e.currentTarget as HTMLButtonElement;
        setBusy(btn, true, "Enviando…");
        try {
          clearTimeout(timer);
          if (saving) await saving;
          clearTimeout(timer);
          if (version > savedVersion) await save();
          clearTimeout(timer);
          if (saveError) throw saveError;
          await call("prode", "confirm-entry", { season: season!.year });
          toast("Predicción enviada. Un administrador tiene que confirmar tu participación.");
          setTimeout(() => location.reload(), 600);
        } catch (err) {
          $("#m-msg", back)!.innerHTML = errorBox(err instanceof AppError || err instanceof Error ? err : new Error(String(err)));
          setBusy(btn, false);
        }
      });
    }

    renderAll();
}

mount(
  <Boot active="mis-predicciones" requireAuth>
    {(me) => <DomPage run={(main) => page(me, main)} />}
  </Boot>,
);
