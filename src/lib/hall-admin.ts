import type { HallChampion } from "./hall";
import { championPhoto, frameStyle, queryChampions } from "./hall";
import { AppError, must, sb } from "./sb";
import { $, drawnCheck, errorBox, esc, setBusy, toast } from "./ui";

const MAX_EDGE = 2000;

type Person = { id: string; display_name: string; trophy_hidden: boolean };

async function toJpeg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new AppError("Esa foto no se pudo leer. Probá con JPG, PNG o WEBP."));
      el.src = url;
    });
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new AppError("El navegador no pudo preparar la foto.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new AppError("No se pudo comprimir la foto.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function hallAdmin(el: HTMLElement): Promise<void> {
  let rows: HallChampion[] = [];
  let editing: HallChampion | null = null;
  let file: File | null = null;
  let preview: string | null = null;
  let focusX = 50;
  let focusY = 50;
  let zoom = 1;
  let draftYear = "";
  let draftName = "";
  let draftTeam = "";
  let draftPoints = "";
  let draftPos = "";
  let draftUsers: string[] = [];
  let people: Person[] = [];
  let links = new Map<number, string[]>();
  let dragging: { x: number; y: number; fx: number; fy: number } | null = null;
  let showHidden = false;

  const [loaded, profs] = await Promise.all([
    queryChampions(),
    sb.from("profiles").select("id, display_name, trophy_hidden").order("display_name"),
  ]);
  if (!el.isConnected) return;
  if (!loaded) {
    el.innerHTML = errorBox(new AppError("El salón todavía no está disponible en la base."));
    return;
  }
  if (profs.error) {
    el.innerHTML = errorBox(new AppError(profs.error.message));
    return;
  }
  rows = loaded;
  people = ((profs.data ?? []) as { id: string; display_name: string; trophy_hidden?: boolean }[]).map((person) => ({
    id: person.id,
    display_name: person.display_name,
    trophy_hidden: Boolean(person.trophy_hidden),
  }));
  links = new Map();
  const syncLinks = async () => {
    const fresh = await sb.from("champion_links").select("year, user_id");
    if (fresh.error) throw new AppError(fresh.error.message);
    const next = new Map<number, string[]>();
    for (const row of (fresh.data ?? []) as { year: number; user_id: string }[]) {
      const list = next.get(Number(row.year)) ?? [];
      list.push(row.user_id);
      next.set(Number(row.year), list);
    }
    links = next;
  };
  await syncLinks();
  if (!el.isConnected) return;

  const snapshotDraft = () => {
    draftYear = $<HTMLInputElement>("#hall-year", el)?.value ?? draftYear;
    draftName = $<HTMLInputElement>("#hall-name", el)?.value ?? draftName;
    draftTeam = $<HTMLInputElement>("#hall-team", el)?.value ?? draftTeam;
    draftPoints = $<HTMLInputElement>("#hall-points", el)?.value ?? draftPoints;
    draftPos = $<HTMLInputElement>("#hall-pos", el)?.value ?? draftPos;
    draftUsers = [...el.querySelectorAll<HTMLInputElement>('input[name="trophy-user"]:checked')].map((item) => item.value);
  };

  const paint = () => {
    if (!el.isConnected) return;
    const src = preview ?? (editing ? championPhoto(editing.photo_path) : null);
    const visiblePeople = people.filter((person) => !person.trophy_hidden || draftUsers.includes(person.id));
    const hiddenPeople = people.filter((person) => person.trophy_hidden && !draftUsers.includes(person.id));
    const linkRow = (person: Person) =>
      `<div class="link-row"><label class="check"><input type="checkbox" name="trophy-user" value="${esc(person.id)}" ${draftUsers.includes(person.id) ? "checked" : ""}>${drawnCheck}${esc(person.display_name)}</label><button class="btn btn-sm" type="button" data-trophy-hide="${esc(person.id)}" data-on="${person.trophy_hidden ? "0" : "1"}">${person.trophy_hidden ? "Mostrar" : "Ocultar"}</button></div>`;
    el.innerHTML = `<div class="grid-2">
      <form class="panel form-grid" id="hall-form" novalidate>
        <div class="panel-head"><div><span class="eyebrow">Salón de la fama</span><h2>${editing ? `Editar ${editing.year}` : "Nuevo trofeo"}</h2></div></div>
        <div class="crop-frame" id="crop-frame">
          <div class="fame-photo" style="${frameStyle({ focus_x: focusX, focus_y: focusY, zoom })}">
            ${src ? `<img src="${esc(src)}" alt="Vista previa del encuadre" draggable="false">` : `<span class="fame-letter">+</span>`}
          </div>
        </div>
        <p class="muted">Arrastrá la foto para acomodar el encuadre. La barra la acerca sin deformarla.</p>
        <label class="field"><span>Acercar</span><input type="range" id="crop-zoom" min="1" max="2.5" step="0.01" value="${zoom}"></label>
        <label class="field"><span>Fotografía</span><input type="file" id="hall-file" accept="image/jpeg,image/png,image/webp,image/gif"></label>
        <div class="form-grid cols-2">
          <label class="field"><span>Año del trofeo</span><input type="number" id="hall-year" min="1990" max="2100" required value="${esc(draftYear)}"></label>
          <label class="field"><span>Nombre en el salón</span><input type="text" id="hall-name" maxlength="40" required value="${esc(draftName)}" placeholder="Apodo"></label>
        </div>
        <div class="form-grid cols-2">
          <label class="field"><span>Escudería de esa temporada</span><input type="text" id="hall-team" maxlength="60" value="${esc(draftTeam)}" placeholder="Solo si quedó registrada"></label>
          <label class="field"><span>Puntos finales</span><input type="number" id="hall-points" min="0" step="1" value="${esc(draftPoints)}" placeholder="Opcional"></label>
        </div>
        <label class="field"><span>Posición final</span><input type="number" id="hall-pos" min="1" step="1" value="${esc(draftPos)}" placeholder="Opcional"></label>
        <fieldset class="field trophy-links"><legend>Cuentas que reciben este trofeo</legend>
          ${visiblePeople.length ? `<div class="link-list">${visiblePeople.map(linkRow).join("")}</div>` : `<p class="muted">${people.length ? "Todas las cuentas de esta lista están ocultas." : "No hay cuentas para vincular."}</p>`}
          ${
            hiddenPeople.length
              ? `<div class="hidden-links"><button class="btn btn-sm" type="button" id="toggle-hidden">${showHidden ? "Cerrar cuentas ocultas" : `Cuentas ocultas (${hiddenPeople.length})`}</button>${
                  showHidden ? `<div class="link-list">${hiddenPeople.map(linkRow).join("")}</div>` : ""
                }</div>`
              : ""
          }
          <small>Elegí una o más si el título fue compartido. Ocultar saca de esta lista las cuentas de prueba; no borra la cuenta ni un trofeo ya asignado. Al guardar, el trofeo se publica en todo el sitio. Repetir el mismo año no suma otro campeonato.</small>
        </fieldset>
        <div id="hall-msg"></div>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">${editing ? "Guardar cambios" : "Agregar al salón"}</button>
          ${editing ? `<button class="btn" type="button" id="hall-cancel">Cancelar</button>` : ""}
        </div>
      </form>
      <div class="panel">
        <div class="panel-head"><div><span class="eyebrow">De la más reciente</span><h2>Ediciones</h2></div></div>
        ${
          rows.length
            ? `<div class="list">${rows
                .map((row) => {
                  const photo = championPhoto(row.photo_path);
                  const linked = (links.get(row.year) ?? []).map((id) => people.find((person) => person.id === id)?.display_name).filter((name): name is string => Boolean(name));
                  return `<div class="list-row hall-admin-row"><span class="hall-admin-thumb fame-photo" style="${frameStyle(row)}">${photo ? `<img src="${esc(photo)}" alt="" draggable="false">` : `<span class="fame-letter">${esc(row.champion.slice(0, 1))}</span>`}</span><div class="grow"><b>${esc(row.champion)}</b><small>${row.year}${linked.length ? ` · ${esc(linked.join(", "))}` : " · sin cuenta vinculada"}</small></div><button class="btn btn-sm" type="button" data-edit="${row.year}">Editar</button><button class="btn btn-sm btn-danger" type="button" data-del="${row.year}">Eliminar</button></div>`;
                })
                .join("")}</div>`
            : `<p class="muted">Todavía no hay campeones cargados.</p>`
        }
      </div>
    </div>`;

    const frame = $<HTMLElement>("#crop-frame", el);
    if (!frame) return;
    frame.addEventListener("pointerdown", (event) => {
      if (!src) return;
      dragging = { x: event.clientX, y: event.clientY, fx: focusX, fy: focusY };
      frame.setPointerCapture(event.pointerId);
    });
    frame.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      const rect = frame.getBoundingClientRect();
      focusX = clamp(dragging.fx - ((event.clientX - dragging.x) / rect.width) * 100);
      focusY = clamp(dragging.fy - ((event.clientY - dragging.y) / rect.height) * 100);
      const photo = frame.querySelector(".fame-photo") as HTMLElement;
      photo.setAttribute("style", frameStyle({ focus_x: focusX, focus_y: focusY, zoom }));
    });
    const stop = () => {
      dragging = null;
    };
    frame.addEventListener("pointerup", stop);
    frame.addEventListener("pointercancel", stop);
    $<HTMLInputElement>("#crop-zoom", el)?.addEventListener("input", (event) => {
      zoom = Number((event.target as HTMLInputElement).value);
      const photo = frame.querySelector(".fame-photo") as HTMLElement;
      photo.setAttribute("style", frameStyle({ focus_x: focusX, focus_y: focusY, zoom }));
    });
    $<HTMLInputElement>("#hall-year", el)?.addEventListener("input", (event) => {
      draftYear = (event.target as HTMLInputElement).value;
    });
    $<HTMLInputElement>("#hall-name", el)?.addEventListener("input", (event) => {
      draftName = (event.target as HTMLInputElement).value;
    });
    $<HTMLInputElement>("#hall-team", el)?.addEventListener("input", (event) => {
      draftTeam = (event.target as HTMLInputElement).value;
    });
    $<HTMLInputElement>("#hall-points", el)?.addEventListener("input", (event) => {
      draftPoints = (event.target as HTMLInputElement).value;
    });
    $<HTMLInputElement>("#hall-pos", el)?.addEventListener("input", (event) => {
      draftPos = (event.target as HTMLInputElement).value;
    });
    el.querySelectorAll<HTMLInputElement>('input[name="trophy-user"]').forEach((box) =>
      box.addEventListener("change", () => {
        draftUsers = [...el.querySelectorAll<HTMLInputElement>('input[name="trophy-user"]:checked')].map((item) => item.value);
      }),
    );
    $("#toggle-hidden", el)?.addEventListener("click", () => {
      snapshotDraft();
      showHidden = !showHidden;
      paint();
    });
    el.querySelectorAll<HTMLButtonElement>("[data-trophy-hide]").forEach((btn) =>
      btn.addEventListener("click", () => {
        snapshotDraft();
        void setHidden(btn.dataset.trophyHide ?? "", btn.dataset.on === "1", btn);
      }),
    );
    $<HTMLInputElement>("#hall-file", el)?.addEventListener("change", (event) => {
      const next = (event.target as HTMLInputElement).files?.[0] ?? null;
      if (!next) return;
      if (!next.type.startsWith("image/")) {
        const msg = $("#hall-msg", el);
        if (msg) msg.innerHTML = errorBox(new AppError("Elegí un archivo de imagen."));
        return;
      }
      if (preview) URL.revokeObjectURL(preview);
      file = next;
      preview = URL.createObjectURL(next);
      focusX = 50;
      focusY = 50;
      zoom = 1;
      paint();
    });
    $<HTMLFormElement>("#hall-form", el)?.addEventListener("submit", (event) => {
      event.preventDefault();
      void save();
    });
    $("#hall-cancel", el)?.addEventListener("click", () => {
      clearDraft();
      paint();
    });
    el.querySelectorAll<HTMLButtonElement>("[data-edit]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const row = rows.find((item) => item.year === Number(btn.dataset.edit));
        if (!row) return;
        clearDraft();
        editing = row;
        draftYear = String(row.year);
        draftName = row.champion;
        draftTeam = row.team_name ?? "";
        draftPoints = row.points == null ? "" : String(row.points);
        draftPos = row.finish_position == null ? "" : String(row.finish_position);
        draftUsers = [...(links.get(row.year) ?? [])];
        focusX = row.focus_x;
        focusY = row.focus_y;
        zoom = row.zoom;
        paint();
      }),
    );
    el.querySelectorAll<HTMLButtonElement>("[data-del]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const year = Number(btn.dataset.del);
        const row = rows.find((item) => item.year === year);
        if (!row || !confirm(`¿Sacar a ${row.champion} (${year}) del salón?`)) return;
        void remove(row);
      }),
    );
  };

  const clearDraft = () => {
    if (preview) URL.revokeObjectURL(preview);
    preview = null;
    file = null;
    editing = null;
    draftYear = "";
    draftName = "";
    draftTeam = "";
    draftPoints = "";
    draftPos = "";
    draftUsers = [];
    focusX = 50;
    focusY = 50;
    zoom = 1;
  };

  const save = async () => {
    const btn = $<HTMLButtonElement>("#hall-form button[type=submit]", el);
    const msg = $("#hall-msg", el);
    if (!msg) return;
    msg.innerHTML = "";
      const year = Number($<HTMLInputElement>("#hall-year", el)?.value ?? "");
      const champion = $<HTMLInputElement>("#hall-name", el)?.value.trim() ?? "";
      const teamName = $<HTMLInputElement>("#hall-team", el)?.value.trim() || null;
      const pointsRaw = $<HTMLInputElement>("#hall-points", el)?.value.trim() ?? "";
      const posRaw = $<HTMLInputElement>("#hall-pos", el)?.value.trim() ?? "";
      const userIds = [...el.querySelectorAll<HTMLInputElement>('input[name="trophy-user"]:checked')].map((item) => item.value);
      try {
        if (!Number.isInteger(year) || year < 1990 || year > 2100) throw new AppError("El año tiene que estar entre 1990 y 2100.");
        if (!champion || champion.length > 40) throw new AppError("El nombre del campeón tiene que tener entre 1 y 40 caracteres.");
        if (!editing && rows.some((row) => row.year === year)) throw new AppError("Ese año ya tiene un campeón. Editalo desde la lista.");
        const points = pointsRaw === "" ? null : Number(pointsRaw);
        const finish = posRaw === "" ? null : Number(posRaw);
        if (points != null && (!Number.isInteger(points) || points < 0)) throw new AppError("Los puntos finales tienen que ser un entero de cero para arriba.");
        if (finish != null && (!Number.isInteger(finish) || finish < 1)) throw new AppError("La posición final tiene que ser un entero de 1 para arriba.");
      setBusy(btn, true, "Guardando…");
      let photoPath = editing?.photo_path ?? null;
      if (file) {
        const blob = await toJpeg(file);
        const path = `${year}/${Date.now()}.jpg`;
        const up = await sb.storage.from("champions").upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (up.error) throw new AppError(`No se pudo subir la foto: ${up.error.message}`);
        if (photoPath) await sb.storage.from("champions").remove([photoPath]);
        photoPath = path;
      }
      if (editing && editing.year !== year) must(await sb.from("champion_links").delete().eq("year", editing.year).select("year"));
      const payload = {
        year,
        champion,
        photo_path: photoPath,
        focus_x: round(focusX),
        focus_y: round(focusY),
        zoom: round(zoom),
        team_name: teamName,
        points,
        finish_position: finish,
        updated_at: new Date().toISOString(),
      };
      const saved = must(await (editing
        ? sb.from("hall_champions").update(payload).eq("year", editing.year).select("year")
        : sb.from("hall_champions").insert(payload).select("year"))) as { year: number }[];
      if (!saved.length) throw new AppError("No se pudo guardar. Solo un administrador puede modificar el salón.");
      must(await sb.from("champion_links").delete().eq("year", year).select("year"));
      if (userIds.length) {
        const linked = must(await sb.from("champion_links").insert(userIds.map((id) => ({ year, user_id: id }))).select("user_id")) as { user_id: string }[];
        if (linked.length !== userIds.length) throw new AppError("No se pudieron vincular todas las cuentas. Solo un administrador puede asignar trofeos.");
      }
      toast(editing ? "Campeón actualizado." : "Campeón agregado al salón.");
      clearDraft();
      rows = (await queryChampions()) ?? [];
      await syncLinks();
      paint();
    } catch (error) {
      msg.innerHTML = errorBox(error);
      setBusy(btn, false);
    }
  };

  const setHidden = async (id: string, on: boolean, btn: HTMLButtonElement) => {
    const msg = $("#hall-msg", el);
    const person = people.find((item) => item.id === id);
    if (!person) return;
    if (msg) msg.innerHTML = "";
    setBusy(btn, true, on ? "Ocultando…" : "Mostrando…");
    try {
      must(await sb.rpc("set_trophy_hidden", { p_user: id, p_on: on }));
      person.trophy_hidden = on;
      if (on && !draftUsers.includes(id)) showHidden = true;
      toast(on ? `${person.display_name} quedó oculta de esta lista.` : `${person.display_name} volvió a la lista.`);
      paint();
    } catch (error) {
      if (msg) msg.innerHTML = errorBox(error);
      setBusy(btn, false);
    }
  };

  const remove = async (row: HallChampion) => {
    const msg = $("#hall-msg", el);
    try {
      const gone = must(await sb.from("hall_champions").delete().eq("year", row.year).select("year")) as { year: number }[];
      if (!gone.length) throw new AppError("No se pudo eliminar. Solo un administrador puede modificar el salón.");
      if (row.photo_path) await sb.storage.from("champions").remove([row.photo_path]);
      if (editing?.year === row.year) clearDraft();
      toast("Campeón eliminado.");
      rows = (await queryChampions()) ?? rows.filter((item) => item.year !== row.year);
      await syncLinks();
      paint();
    } catch (error) {
      if (msg) msg.innerHTML = errorBox(error);
    }
  };

  paint();
}

const clamp = (value: number) => Math.min(100, Math.max(0, value));
const round = (value: number) => Math.round(value * 100) / 100;
