import { clearSeasonCache, getSeason, loadSeason, rememberProfile, type Profile, type Team } from "../lib/data";
import { crestMark } from "../lib/identity";
import { boot } from "../lib/layout";
import { accentFor, accentOf, identHtml, isDefending, palmaresHtml } from "../lib/marks";
import { AppError, must, sb } from "../lib/sb";
import { $, avatar, errorBox, esc, pageHead, setBusy, toast } from "../lib/ui";

const MAX_BYTES = 2 * 1024 * 1024;

boot(
  "mi-perfil",
  async ({ me, main }) => {
    const p: Profile = { ...me! };
    const season = await getSeason();
    const d = season ? await loadSeason(season) : null;
    const squads: Team[] = d?.teams ?? [];
    const teams = squads.map((t) => t.name);
    const drivers = d?.drivers.map((x) => x.full_name) ?? [];
    let file: File | null = null;

    main.innerHTML = `${pageHead("Tu ficha", "Mi perfil", "Así te ven los demás en la galería, la tabla y la gala!", `<a class="btn btn-sm" href="participante.html?user=${p.id}">Ver mi ficha pública</a>`)}
      <div class="grid-2">
        <form class="panel" id="form" novalidate>
          <div class="form-grid">
            <label class="field"><span>Nombre visible</span><input type="text" name="display_name" maxlength="30" required value="${esc(p.display_name)}"></label>
            <div class="field"><span>Foto</span>
              <div style="display:flex;align-items:center;gap:12px"><span id="av">${avatar(p, 56)}</span>
                <label class="btn btn-sm">Elegir imagen<input type="file" id="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>
                ${p.avatar_url ? `<button type="button" class="btn btn-sm btn-danger" id="rm-photo">Quitar</button>` : ""}
              </div><small>PNG, JPG, WEBP o GIF de hasta 2 MB.</small></div>
            <div class="form-grid cols-2">
              <label class="field"><span>Escudería favorita</span><input type="text" name="favorite_team" maxlength="60" list="teams" value="${esc(p.favorite_team ?? "")}"></label>
              <label class="field"><span>Piloto favorito</span><input type="text" name="favorite_driver" maxlength="60" list="drivers" value="${esc(p.favorite_driver ?? "")}"></label>
            </div>
            <datalist id="teams">${teams.map((t) => `<option value="${esc(t)}">`).join("")}</datalist>
            <datalist id="drivers">${drivers.map((t) => `<option value="${esc(t)}">`).join("")}</datalist>
            <label class="field"><span>Frase personal</span><input type="text" name="tagline" maxlength="140" value="${esc(p.tagline ?? "")}" placeholder="Este año sí, el campeonato es mío."></label>
            <label class="field"><span>Biografía</span><textarea name="bio" maxlength="800">${esc(p.bio ?? "")}</textarea></label>
            <label class="field"><span>Número de competición</span><input type="number" name="race_number" min="0" max="999" step="1" value="${p.race_number ?? ""}"></label>
            <div class="identity-card" id="identity"></div>
          </div>
          <div id="msg" style="margin-top:14px"></div>
          <div class="form-actions"><button class="btn btn-primary" type="submit">Guardar perfil</button></div>
        </form>
        <div>
          <span class="eyebrow">Vista previa</span>
          <div id="preview" style="max-width:280px;margin-top:10px"></div>
        </div>
      </div>
      ${palmaresHtml(p.id)}`;

    const form = $<HTMLFormElement>("#form")!;
    const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value.trim();
    let previewUrl: string | null = null;

    const draft = (): Profile => ({
      ...p,
      display_name: val("display_name") || p.display_name,
      favorite_team: val("favorite_team") || null,
      favorite_driver: val("favorite_driver") || null,
      tagline: val("tagline") || null,
      bio: val("bio") || null,
      race_number: val("race_number") === "" ? null : Number(val("race_number")),
      chart_color: (val("favorite_team") || null) === (p.favorite_team ?? null) ? accentOf(p.id) : accentFor({ favorite_team: val("favorite_team") || null }, squads),
      avatar_url: previewUrl ?? p.avatar_url,
    });
    const preview = () => {
      const x = draft();
      const colour = x.chart_color;
      const defending = isDefending(p.id);
      const named = defending ? identHtml({ ...p, display_name: x.display_name }) : `<span class="ident"><b class="who-name" style="color:${esc(colour)}">${esc(x.display_name)}</b></span>`;
      $("#av")!.innerHTML = avatar(x, 56, { ring: colour });
      $("#identity")!.innerHTML = `<span class="eyebrow">Identidad</span><div class="identity-line">${crestMark(x.favorite_team)}<span class="swatch" style="background:${esc(colour)}"></span><span>${esc(x.favorite_team || "Sin escudería favorita")}</span></div><p class="muted">El color sale de la escudería. Si la cambiás, se actualiza en toda la temporada.</p>`;
      $("#preview")!.innerHTML = `<div class="person" style="--c:${esc(colour)}"><div class="bar"></div>${x.race_number != null ? `<span class="num">#${x.race_number}</span>` : ""}
        <div class="body">${avatar(x, 84, { ring: colour })}<h3>${named}</h3><span class="team">${esc(x.favorite_team ?? "Sin escudería favorita")}</span>${x.tagline ? `<span class="muted" style="font-size:12px">“${esc(x.tagline)}”</span>` : ""}</div>
        <div class="foot"><span>Posición <b>—</b></span><span>Puntos <b>—</b></span></div></div>`;
    };
    form.addEventListener("input", preview);
    preview();

    $<HTMLInputElement>("#file")!.addEventListener("change", (e) => {
      const f = (e.target as HTMLInputElement).files?.[0] ?? null;
      if (f && f.size > MAX_BYTES) {
        $("#msg")!.innerHTML = errorBox(new Error("La imagen pesa más de 2 MB. Elegí una más liviana."));
        return;
      }
      file = f;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = f ? URL.createObjectURL(f) : null;
      preview();
    });
    $("#rm-photo")?.addEventListener("click", () => {
      p.avatar_url = null;
      file = null;
      previewUrl = null;
      preview();
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $<HTMLButtonElement>("#form button[type=submit]")!;
      $("#msg")!.innerHTML = "";
      const x = draft();
      try {
        if (!val("display_name")) throw new AppError("Poné un nombre visible.");
        if (x.race_number !== null && (!Number.isInteger(x.race_number) || x.race_number < 0 || x.race_number > 999)) {
          throw new AppError("El número de competición tiene que ser un entero entre 0 y 999.");
        }
        setBusy(btn, true, "Guardando…");
        let avatarUrl = p.avatar_url;
        if (file) {
          const ext = (file.name.split(".").pop() ?? "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
          const path = `${p.id}/avatar-${Date.now()}.${ext}`;
          const up = await sb.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
          if (up.error) throw new AppError(`No se pudo subir la foto: ${up.error.message}`);
          avatarUrl = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
        }
        const patch = {
          display_name: x.display_name,
          favorite_team: x.favorite_team,
          favorite_driver: x.favorite_driver,
          tagline: x.tagline,
          bio: x.bio,
          race_number: x.race_number,
          chart_color: x.chart_color,
          avatar_url: avatarUrl,
        };
        must(await sb.from("profiles").update(patch).eq("id", p.id).select("id").single());
        Object.assign(p, patch);
        rememberProfile(p);
        clearSeasonCache();
        file = null;
        previewUrl = null;
        toast("Perfil guardado.");
        $("#msg")!.innerHTML = `<div class="alert alert-ok">Perfil guardado.</div>`;
        const label = $(".user-btn > span:last-child");
        if (label) label.textContent = p.display_name;
      } catch (err) {
        $("#msg")!.innerHTML = errorBox(err);
      } finally {
        setBusy(btn, false);
      }
    });
  },
  { requireAuth: true },
);
