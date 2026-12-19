import { closeAt, getSeason, loadSeason, validRaces } from "../lib/data";
import { DEFAULT_RULES } from "../../supabase/functions/_shared/scoring.ts";
import { notifyIdentity } from "../react/html";
import { Boot, mount, useSeasonPage } from "../react/layout";
import { Chip, ErrorBox, PageHead } from "../react/ui";
import { fmtDateTime } from "../lib/ui";

function ReglamentoPage() {
  const { data, error } = useSeasonPage(async () => {
    const season = await getSeason();
    const d = season ? await loadSeason(season) : null;
    notifyIdentity();
    return { season, d };
  });
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;
  const { season, d } = data;
  const r = d?.rules ?? { ...DEFAULT_RULES, tiebreakers: null, locked: false };
  const races = d ? validRaces(d.races).length : 0;
  const close = d ? closeAt(d) : null;
  const example = 3 + 5;
  return (
    <>
      <PageHead eyebrow="Cómo se juega" title="Reglamento" subtitle={season ? `${season.name}${r.locked ? " · reglamento bloqueado" : ""}` : undefined} />
      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Fila por fila</span>
              <h2>Puntaje</h2>
            </div>
          </div>
          <table className="data rules-table">
            <tbody>
              <tr>
                <td>Posición final exacta</td>
                <td>{r.position_exact}</td>
              </tr>
              <tr>
                <td>Diferencia de una posición</td>
                <td>{r.position_near}</td>
              </tr>
              <tr>
                <td>Diferencia mayor</td>
                <td>0</td>
              </tr>
              <tr>
                <td>Victorias exactas</td>
                <td>{r.wins_exact}</td>
              </tr>
              <tr>
                <td>Diferencia de una victoria</td>
                <td>{r.wins_near}</td>
              </tr>
              <tr>
                <td>Diferencia mayor</td>
                <td>0</td>
              </tr>
            </tbody>
          </table>
          <p className="muted" style={{ marginTop: 14 }}>
            Si el piloto o constructor sumó cero victorias reales, el puntaje por victorias es siempre cero, sin importar la predicción.
          </p>
        </div>
        <div className="panel prose">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Tu apuesta fuerte</span>
              <h2>Multiplicador X2</h2>
            </div>
          </div>
          <p>
            En cada categoría (pilotos y constructores) podés marcar <b>una sola fila</b> con <span className="x2-tag">X2</span>: esa fila duplica todo lo que sume, posición y victorias.
          </p>
          <p className="alert alert-gold">
            Ejemplo: 3 pts por posición + 5 por victorias = {example} → con X2 = {example * 2} pts
          </p>
          <p>
            Configuración vigente: X2 {r.x2_required ? <Chip text="Obligatorio" kind="chip-gold" /> : <Chip text="Opcional" />} · máximo uno por categoría.
          </p>
        </div>
        <div className="panel prose">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Si hay igualdad</span>
              <h2>Desempate</h2>
            </div>
          </div>
          <ol>
            <li>Más puntos totales.</li>
            <li>Más posiciones exactas acertadas.</li>
            <li>Más victorias acertadas.</li>
            <li>Menor error acumulado en posiciones.</li>
            <li>Menor error acumulado en victorias.</li>
            <li>Posición compartida si el empate persiste.</li>
          </ol>
        </div>
        <div className="panel prose">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Antes de la largada</span>
              <h2>Inscripción</h2>
            </div>
          </div>
          <p>Desde Mis predicciones armás tu predicción. Cuando está completa la enviás y un administrador confirma tu participación. Para poder enviarla:</p>
          <ul>
            <li>Ordená a todos los pilotos y a todos los constructores, sin repetir posiciones.</li>
            <li>
              Las victorias de los pilotos tienen que sumar exactamente las carreras del calendario{races ? ` (${races})` : ""}, y lo mismo las de los constructores.
            </li>
            {r.enforce_team_wins ? <li>Las victorias de cada constructor tienen que ser iguales a la suma de las victorias de sus pilotos.</li> : null}
            <li>
              Como máximo un X2 por categoría{r.x2_required ? " (y es obligatorio elegirlo)" : ""}.
            </li>
          </ul>
          <p>
            Las inscripciones cierran {close ? (
              <>
                el <b>{fmtDateTime(close)}</b> (hora ARG)
              </>
            ) : (
              "en la fecha que defina el administrador"
            )}{" "}
            o con la largada del primer Gran Premio, lo que pase antes. El cierre lo decide el reloj del servidor. Después del cierre no se puede editar nada y las predicciones de todos se hacen públicas.
          </p>
          {r.tiebreakers ? <p className="muted">Criterios configurados: {r.tiebreakers}.</p> : null}
        </div>
      </div>
    </>
  );
}

mount(
  <Boot active="reglamento" width="read">
    {() => <ReglamentoPage />}
  </Boot>,
);
