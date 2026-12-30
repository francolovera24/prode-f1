import type { SeasonData } from "./data";
import { seasonStories, type PublishedStory } from "./news-build";
import { TONE_LABEL, type Tone } from "./news";
import { dropEdit, dropEdits, saveDesk, saveEdit, type NewsDesk } from "./news-store";
import { $, errorBox, esc, setBusy, toast } from "./ui";

const TONES: Tone[] = ["tradicional", "equilibrado", "dramatico", "brainrot"];

export async function newsDesk(el: HTMLElement, d: SeasonData): Promise<void> {
  let desk: NewsDesk = { tone: "equilibrado", variant: 0, phrases: [] };
  let stories: PublishedStory[] = [];
  let phrase = "";
  try {
    const loaded = await seasonStories(d);
    desk = loaded.desk;
    stories = loaded.stories;
  } catch (e) {
    el.innerHTML = errorBox(e);
    return;
  }
  if (!el.isConnected) return;
  paint();

  function paint() {
    if (!el.isConnected) return;
    el.innerHTML = `<section class="panel news-desk">
      <div class="pad-head"><div><span class="eyebrow">F1 PRODE NEWS</span><h2>Redacción</h2></div></div>
      <p class="dim">El modo cambia el tono, no la tabla. Equilibrado es el predeterminado. Una nota editada a mano se mantiene hasta que la descartes o regeneres el diario.</p>
      <div class="news-tones">${TONES.map((tone) => `<label class="check"><input type="radio" name="tone" value="${tone}" ${desk.tone === tone ? "checked" : ""}><span>${esc(TONE_LABEL[tone])}</span></label>`).join("")}</div>
      <div class="form-actions"><button class="btn btn-primary" id="news-save" type="button">Guardar tono</button><button class="btn" id="news-regen" type="button">Regenerar el diario</button></div>
      <p id="news-msg"></p>
      <div class="news-phrases">
        <h3>Expresiones propias</h3>
        <p class="dim">Se usan solo cuando el tono ya permite una expresión informal, y nunca reemplazan la cifra.</p>
        <div class="form-actions"><input id="news-phrase" type="text" maxlength="40" placeholder="Una expresión corta" value="${esc(phrase)}"><button class="btn" id="news-add" type="button">Agregar</button></div>
        <ul>${desk.phrases.map((p, i) => `<li><span>${esc(p)}</span><button type="button" data-drop-phrase="${i}">Quitar</button></li>`).join("") || `<li class="dim">Todavía no agregaste ninguna.</li>`}</ul>
      </div>
      ${stories.length ? editions(stories) : `<p class="dim">Cuando haya fechas cargadas, las notas van a aparecer acá.</p>`}
    </section>`;
    el.querySelectorAll<HTMLInputElement>("input[name=tone]").forEach((input) => input.addEventListener("change", () => {
      if (TONES.includes(input.value as Tone)) desk.tone = input.value as Tone;
    }));
    $("#news-phrase", el)?.addEventListener("input", (ev) => {
      phrase = (ev.target as HTMLInputElement).value;
    });
    $("#news-save", el)?.addEventListener("click", () => saveTone($("#news-save", el) as HTMLButtonElement));
    $("#news-regen", el)?.addEventListener("click", () => regenerate($("#news-regen", el) as HTMLButtonElement));
    $("#news-add", el)?.addEventListener("click", () => addPhrase());
    el.querySelectorAll<HTMLButtonElement>("[data-drop-phrase]").forEach((btn) => btn.addEventListener("click", () => {
      desk.phrases.splice(Number(btn.dataset.dropPhrase), 1);
      phrase = "";
      void persist($("#news-add", el) as HTMLButtonElement | null, "Expresión quitada.");
    }));
    el.querySelectorAll<HTMLButtonElement>("[data-save-story]").forEach((btn) => btn.addEventListener("click", () => storeStory(btn.dataset.saveStory!, btn)));
    el.querySelectorAll<HTMLButtonElement>("[data-clear-story]").forEach((btn) => btn.addEventListener("click", () => clearStory(btn.dataset.clearStory!, btn)));
  }

  function editions(list: PublishedStory[]): string {
    const groups: PublishedStory[][] = [];
    for (const story of list) {
      const last = groups[groups.length - 1];
      if (!last || last[0].round !== story.round) groups.push([story]);
      else last.push(story);
    }
    return groups.map((group, index) => `<details class="news-round" ${index === 0 ? "open" : ""}>
      <summary>Fecha ${group[0].round} · ${esc(group[0].race)} · ${group.length} notas</summary>
      ${group.map(editor).join("")}
    </details>`).join("");
  }

  function editor(story: PublishedStory): string {
    return `<article class="news-editor">
      <header><span class="news-kicker${story.level >= 3 ? " hot" : ""}">${esc(story.kicker)}</span><span class="dim">R${story.round} · ${esc(story.race)}${story.edited ? " · editada" : ""}</span></header>
      <label class="field"><span>Titular</span><input data-headline="${esc(story.id)}" type="text" maxlength="140" value="${esc(story.headline)}"></label>
      <label class="field"><span>Texto</span><textarea data-body="${esc(story.id)}" maxlength="1200">${esc(story.body)}</textarea></label>
      <p class="news-facts">${esc(story.facts)}</p>
      <div class="form-actions"><button class="btn btn-primary" type="button" data-save-story="${esc(story.id)}">Guardar nota</button>${story.edited ? `<button class="btn" type="button" data-clear-story="${esc(story.id)}">Volver a la generada</button>` : ""}</div>
    </article>`;
  }

  async function persist(btn: HTMLButtonElement | null, ok: string) {
    const msg = $("#news-msg", el);
    if (msg) msg.innerHTML = "";
    setBusy(btn, true, "Guardando…");
    try {
      await saveDesk(d.season.year, desk);
      toast(ok);
      const loaded = await seasonStories(d);
      desk = loaded.desk;
      stories = loaded.stories;
      phrase = "";
      paint();
    } catch (e) {
      if (msg) msg.innerHTML = errorBox(e);
      setBusy(btn, false);
    }
  }

  async function saveTone(btn: HTMLButtonElement) {
    await persist(btn, "Tono guardado.");
  }

  async function addPhrase() {
    const text = phrase.trim();
    if (text.length < 2 || text.length > 40) {
      toast("La expresión tiene que tener entre 2 y 40 caracteres.", true);
      return;
    }
    if (desk.phrases.length >= 24) {
      toast("Ya hay 24 expresiones. Quitá alguna antes.", true);
      return;
    }
    if (desk.phrases.some((p) => p.toLowerCase() === text.toLowerCase())) return;
    desk.phrases = [...desk.phrases, text];
    phrase = "";
    await persist($("#news-add", el) as HTMLButtonElement | null, "Expresión agregada.");
  }

  async function regenerate(btn: HTMLButtonElement) {
    if (!confirm("Se regeneran todas las notas con el tono elegido y se descartan las ediciones a mano.")) return;
    desk.variant += 1;
    const msg = $("#news-msg", el);
    if (msg) msg.innerHTML = "";
    setBusy(btn, true, "Regenerando…");
    try {
      await saveDesk(d.season.year, desk);
      await dropEdits(d.season.year);
      toast("Diario regenerado.");
      const loaded = await seasonStories(d);
      desk = loaded.desk;
      stories = loaded.stories;
      paint();
    } catch (e) {
      if (msg) msg.innerHTML = errorBox(e);
      setBusy(btn, false);
    }
  }

  async function storeStory(id: string, btn: HTMLButtonElement) {
    const headline = el.querySelector<HTMLInputElement>(`[data-headline="${CSS.escape(id)}"]`)?.value.trim() ?? "";
    const body = el.querySelector<HTMLTextAreaElement>(`[data-body="${CSS.escape(id)}"]`)?.value.trim() ?? "";
    if (headline.length < 4 || body.length < 4) {
      toast("El titular y el texto tienen que decir algo.", true);
      return;
    }
    setBusy(btn, true, "Guardando…");
    try {
      await saveEdit(d.season.year, id, headline.slice(0, 140), body.slice(0, 1200));
      toast("Nota guardada.");
      stories = (await seasonStories(d)).stories;
      paint();
    } catch (e) {
      $("#news-msg", el)!.innerHTML = errorBox(e);
      setBusy(btn, false);
    }
  }

  async function clearStory(id: string, btn: HTMLButtonElement) {
    setBusy(btn, true, "Volviendo…");
    try {
      await dropEdit(d.season.year, id);
      toast("Volvió la nota generada.");
      stories = (await seasonStories(d)).stories;
      paint();
    } catch (e) {
      $("#news-msg", el)!.innerHTML = errorBox(e);
      setBusy(btn, false);
    }
  }
}
