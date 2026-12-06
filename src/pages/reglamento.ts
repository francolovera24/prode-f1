import { closeAt, getSeason, loadSeason, validRaces } from "../lib/data";
import { boot } from "../lib/layout";
import { chip, esc, fmtDateTime, pageHead } from "../lib/ui";
import { DEFAULT_RULES } from "../../supabase/functions/_shared/scoring.ts";

boot(
  "reglamento",
  async ({ main }) => {
    const season = await getSeason();
    const d = season ? await loadSeason(season) : null;
    const r = d?.rules ?? { ...DEFAULT_RULES, tiebreakers: null, locked: false };
    const races = d ? validRaces(d.races).length : 0;
    const close = d ? closeAt(d) : null;
    const example = 3 + 5;

    main.innerHTML = `${pageHead("Cómo se juega", "Reglamento", season ? esc(season.name) + (r.locked ? " · reglamento bloqueado" : "") : "")}
    <div class="grid-2">
      <div class="panel">
        <div class="panel-head"><div><span class="eyebrow">Fila por fila</span><h2>Puntaje</h2></div></div>
        <table class="data rules-table"><tbody>
          <tr><td>Posición final exacta</td><td>${r.position_exact}</td></tr>
          <tr><td>Diferencia de una posición</td><td>${r.position_near}</td></tr>
          <tr><td>Diferencia mayor</td><td>0</td></tr>
          <tr><td>Victorias exactas</td><td>${r.wins_exact}</td></tr>
          <tr><td>Diferencia de una victoria</td><td>${r.wins_near}</td></tr>
          <tr><td>Diferencia mayor</td><td>0</td></tr>
        </tbody></table>
        <p class="muted" style="margin-top:14px">Si el piloto o constructor sumó cero victorias reales, el puntaje por victorias es siempre cero, sin importar la predicción.</p>
      </div>
      <div class="panel prose">
        <div class="panel-head"><div><span class="eyebrow">Tu apuesta fuerte</span><h2>Multiplicador X2</h2></div></div>
        <p>En cada categoría (pilotos y constructores) podés marcar <b>una sola fila</b> con <span class="x2-tag">X2</span>: esa fila duplica todo lo que sume, posición y victorias.</p>
        <p class="alert alert-gold">Ejemplo: 3 pts por posición + 5 por victorias = ${example} → con X2 = ${example * 2} pts</p>
        <p>Configuración vigente: X2 ${r.x2_required ? chip("Obligatorio", "chip-gold") : chip("Opcional")} · máximo uno por categoría.</p>
      </div>
      <div class="panel prose">
        <div class="panel-head"><div><span class="eyebrow">Si hay igualdad</span><h2>Desempate</h2></div></div>
        <ol>
          <li>Más puntos totales.</li>
          <li>Más posiciones exactas acertadas.</li>
          <li>Más victorias acertadas.</li>
          <li>Menor error acumulado en posiciones.</li>
          <li>Menor error acumulado en victorias.</li>
          <li>Posición compartida si el empate persiste.</li>
        </ol>
      </div>
      <div class="panel prose">
        <div class="panel-head"><div><span class="eyebrow">Antes de la largada</span><h2>Inscripción</h2></div></div>
        <p>Desde Mis predicciones armás tu predicción. Cuando está completa la enviás y un administrador confirma tu participación. Para poder enviarla:</p>
        <ul>
          <li>Ordená a todos los pilotos y a todos los constructores, sin repetir posiciones.</li>
          <li>Las victorias de los pilotos tienen que sumar exactamente las carreras del calendario${races ? ` (${races})` : ""}, y lo mismo las de los constructores.</li>
          ${r.enforce_team_wins ? "<li>Las victorias de cada constructor tienen que ser iguales a la suma de las victorias de sus pilotos.</li>" : ""}
          <li>Como máximo un X2 por categoría${r.x2_required ? " (y es obligatorio elegirlo)" : ""}.</li>
        </ul>
        <p>Las inscripciones cierran ${close ? `el <b>${fmtDateTime(close)}</b> (hora ARG)` : "en la fecha que defina el administrador"} o con la largada del primer Gran Premio, lo que pase antes. El cierre lo decide el reloj del servidor. Después del cierre no se puede editar nada y las predicciones de todos se hacen públicas.</p>
        ${r.tiebreakers ? `<p class="muted">Criterios configurados: ${esc(r.tiebreakers)}.</p>` : ""}
      </div>
    </div>`;
  },
  { width: "read" },
);
