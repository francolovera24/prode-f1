import { confirmedIds, getSeason, loadSeason, personColour, sealPublic } from "../lib/data";
import { boot } from "../lib/layout";
import { identHtml } from "../lib/marks";
import { avatar, empty, esc, pageHead, sealedBanner } from "../lib/ui";

boot("protagonistas", async ({ main }) => {
  const season = await getSeason();
  if (!season) {
    main.innerHTML = pageHead("Galería", "Los protagonistas") + empty("calendar", "Todavía no hay temporada activa", "Cuando el administrador configure la temporada, tus predicciones van a aparecer acá.");
    return;
  }
  const d = sealPublic(await loadSeason(season));
  const ids = confirmedIds(d);
  const pos = new Map(d.prode.map((r) => [r.user_id, r]));
  const sorted = [...ids].sort(
    (a, b) => (pos.get(a)?.position ?? 999) - (pos.get(b)?.position ?? 999) || (d.profiles.get(a)?.display_name ?? "").localeCompare(d.profiles.get(b)?.display_name ?? ""),
  );
  const head = pageHead("Galería", "Los protagonistas", `${ids.length} ${ids.length === 1 ? "participante confirmado" : "participantes confirmados"} en ${esc(season.name)}.`);
  if (!ids.length) {
    main.innerHTML = head + `<div class="panel">${empty("users", "La grilla se está armando", "Cuando los participantes confirmen sus predicciones, sus fichas aparecen en esta galería.")}</div>`;
    return;
  }
  main.innerHTML = `${head}${d.sealed ? sealedBanner(d.sealedLabels) : ""}<div class="people">${sorted
    .map((id, i) => {
      const p = d.profiles.get(id);
      const r = pos.get(id);
      return `<a class="person" style="--c:${personColour(p, i)}" href="participante.html?user=${id}">
        <div class="bar"></div>
        ${p?.race_number != null ? `<span class="num">#${p.race_number}</span>` : ""}
        <div class="body">${avatar(p, 84, { ring: personColour(p, i) })}<h3>${identHtml(p)}</h3><span class="team">${esc(p?.favorite_team ?? "Sin escudería favorita")}</span></div>
        <div class="foot"><span>Posición <b>${d.sealed ? "Oculto" : r ? `P${r.position}` : "—"}</b></span><span>Puntos <b>${d.sealed ? "Oculto" : r?.total_points ?? 0}</b></span></div>
      </a>`;
    })
    .join("")}</div>`;
});
