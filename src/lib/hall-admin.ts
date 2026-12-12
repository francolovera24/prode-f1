import type { HallChampion } from "./hall";
import { championPhoto, frameStyle, queryChampions } from "./hall";
import { AppError, must, sb } from "./sb";
import { $, errorBox, esc, setBusy, toast } from "./ui";

const MAX_EDGE = 2000;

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
  let dragging: { x: number; y: number; fx: number; fy: number } | null = null;

  const loaded = await queryChampions();
  if (!loaded) {
    el.innerHTML = errorBox(new AppError("El salón todavía no está disponible en la base."));
    return;
  }
  rows = loaded;

  const paint = () => {
    const src = preview ?? (editing ? championPhoto(editing.photo_path) : null);
    el.innerHTML = `<div class="grid-2">
      <form class="panel form-grid" id="hall-form" novalidate>
        <div class="panel-head"><div><span class="eyebrow">Salón de la fama</span><h2>${editing ? `Editar ${editing.year}` : "Nuevo campeón"}</h2></div></div>
        <div class="crop-frame" id="crop-frame">
          <div class="fame-photo" style="${frameStyle({ focus_x: focusX, focus_y: focusY, zoom })}">
            ${src ? `<img src="${esc(src)}" alt="Vista previa del encuadre" draggable="false">` : `<span class="fame-letter">+</span>`}
          </div>
        </div>
        <p class="muted">Arrastrá la foto para acomodar el encuadre. La barra la acerca sin deformarla.</p>
        <label class="field"><span>Acercar</span><input type="range" id="crop-zoom" min="1" max="2.5" step="0.01" value="${zoom}"></label>
        <label class="field"><span>Fotografía</span><input type="file" id="hall-file" accept="image/jpeg,image/png,image/webp,image/gif"></label>
        <div class="form-grid cols-2">
          <label class="field"><span>Año</span><input type="number" id="hall-year" min="1990" max="2100" required value="${esc(draftYear)}"></label>
          <label class="field"><span>Campeón</span><input type="text" id="hall-name" maxlength="40" required value="${esc(draftName)}" placeholder="Apodo"></label>
        </div>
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
                  return `<div class="list-row hall-admin-row"><span class="hall-admin-thumb fame-photo" style="${frameStyle(row)}">${photo ? `<img src="${esc(photo)}" alt="" draggable="false">` : `<span class="fame-letter">${esc(row.champion.slice(0, 1))}</span>`}</span><div class="grow"><b>${esc(row.champion)}</b><small>${row.year}</small></div><button class="btn btn-sm" type="button" data-edit="${row.year}">Editar</button><button class="btn btn-sm btn-danger" type="button" data-del="${row.year}">Eliminar</button></div>`;
                })
                .join("")}</div>`
            : `<p class="muted">Todavía no hay campeones cargados.</p>`
        }
      </div>
    </div>`;

    const frame = $<HTMLElement>("#crop-frame")!;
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
    $<HTMLInputElement>("#crop-zoom")!.addEventListener("input", (event) => {
      zoom = Number((event.target as HTMLInputElement).value);
      const photo = frame.querySelector(".fame-photo") as HTMLElement;
      photo.setAttribute("style", frameStyle({ focus_x: focusX, focus_y: focusY, zoom }));
    });
    $<HTMLInputElement>("#hall-year")!.addEventListener("input", (event) => {
      draftYear = (event.target as HTMLInputElement).value;
    });
    $<HTMLInputElement>("#hall-name")!.addEventListener("input", (event) => {
      draftName = (event.target as HTMLInputElement).value;
    });
    $<HTMLInputElement>("#hall-file")!.addEventListener("change", (event) => {
      const next = (event.target as HTMLInputElement).files?.[0] ?? null;
      if (!next) return;
      if (!next.type.startsWith("image/")) {
        $("#hall-msg")!.innerHTML = errorBox(new AppError("Elegí un archivo de imagen."));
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
    $<HTMLFormElement>("#hall-form")!.addEventListener("submit", (event) => {
      event.preventDefault();
      void save();
    });
    $("#hall-cancel")?.addEventListener("click", () => {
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
    focusX = 50;
    focusY = 50;
    zoom = 1;
  };

  const save = async () => {
    const btn = $<HTMLButtonElement>("#hall-form button[type=submit]");
    const msg = $("#hall-msg")!;
    msg.innerHTML = "";
    const year = Number($<HTMLInputElement>("#hall-year")!.value);
    const champion = $<HTMLInputElement>("#hall-name")!.value.trim();
    try {
      if (!Number.isInteger(year) || year < 1990 || year > 2100) throw new AppError("El año tiene que estar entre 1990 y 2100.");
      if (!champion || champion.length > 40) throw new AppError("El nombre del campeón tiene que tener entre 1 y 40 caracteres.");
      if (!editing && rows.some((row) => row.year === year)) throw new AppError("Ese año ya tiene un campeón. Editalo desde la lista.");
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
      const payload = { year, champion, photo_path: photoPath, focus_x: round(focusX), focus_y: round(focusY), zoom: round(zoom), updated_at: new Date().toISOString() };
      const saved = must(await (editing
        ? sb.from("hall_champions").update(payload).eq("year", editing.year).select("year")
        : sb.from("hall_champions").insert(payload).select("year"))) as { year: number }[];
      if (!saved.length) throw new AppError("No se pudo guardar. Solo un administrador puede modificar el salón.");
      toast(editing ? "Campeón actualizado." : "Campeón agregado al salón.");
      clearDraft();
      rows = (await queryChampions()) ?? [];
      paint();
    } catch (error) {
      msg.innerHTML = errorBox(error);
      setBusy(btn, false);
    }
  };

  const remove = async (row: HallChampion) => {
    const msg = $("#hall-msg");
    try {
      const gone = must(await sb.from("hall_champions").delete().eq("year", row.year).select("year")) as { year: number }[];
      if (!gone.length) throw new AppError("No se pudo eliminar. Solo un administrador puede modificar el salón.");
      if (row.photo_path) await sb.storage.from("champions").remove([row.photo_path]);
      if (editing?.year === row.year) clearDraft();
      toast("Campeón eliminado.");
      rows = (await queryChampions()) ?? rows.filter((item) => item.year !== row.year);
      paint();
    } catch (error) {
      if (msg) msg.innerHTML = errorBox(error);
    }
  };

  paint();
}

const clamp = (value: number) => Math.min(100, Math.max(0, value));
const round = (value: number) => Math.round(value * 100) / 100;
