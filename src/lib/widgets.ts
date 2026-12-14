import type { Series } from "./chart";
import { personColour, type SeasonData, type SyncState } from "./data";
import { chartLook } from "./marks";
import { chip, esc, fmtDateTime } from "./ui";

/** Panel de estado de la sincronización con OpenF1 */
export function syncPanel(sync: SyncState | null): string {
  const state =
    !sync || sync.status === "never" ? chip("Sin sincronizar") : sync.status === "ok" ? chip("Conectado", "chip-green", true) : chip("Con error", "chip-red", true);
  return `<dl class="kv">
    <dt>Estado</dt><dd>${state}${sync?.provisional ? ` ${chip("Resultados provisionales", "chip-gold")}` : ""}</dd>
    <dt>Última sincronización</dt><dd>${fmtDateTime(sync?.last_success_at)}</dd>
    <dt>Último GP</dt><dd>${sync?.last_processed_race ? `R${sync.last_processed_round} · ${esc(sync.last_processed_race)}` : "—"}</dd>
    <dt>Próximo GP</dt><dd>${sync?.next_race ? `${esc(sync.next_race)} · ${fmtDateTime(sync.next_race_date)}` : "—"}</dd>
    <dt>Fuente</dt><dd>OpenF1 (api.openf1.org)</dd>
    <dt>Campeonato</dt><dd>${sync?.standings_manual ? chip("Última carrera a mano", "chip-gold", true) : "OpenF1"}</dd>
  </dl>${
    sync?.status === "error" && sync.last_error
      ? `<div class="alert alert-error" style="margin-top:12px"><b>Último error (${fmtDateTime(sync.last_error_at)}):</b> ${esc(sync.last_error)}</div>`
      : ""
  }`;
}

/** Series del gráfico de evolución, ordenadas por la posición actual */
export function historySeries(d: SeasonData, limit?: number): { labels: string[]; titles: string[]; series: Series[]; points: Series[] } {
  const rounds = [...new Set(d.history.map((h) => h.round))].sort((a, b) => a - b);
  const names = new Map(d.history.map((h) => [h.round, h.race_name]));
  const order = [...new Set([...d.prode.map((r) => r.user_id), ...d.history.map((h) => h.user_id)])];
  const ids = limit ? order.slice(0, limit) : order;
  const build = (key: "position" | "total_points") =>
    ids.map((id, i): Series => {
      const p = d.profiles.get(id);
      const byRound = new Map(d.history.filter((h) => h.user_id === id).map((h) => [h.round, h[key]]));
      const look = chartLook(id);
      return {
        id,
        name: p?.display_name ?? "Participante",
        color: personColour(p, i),
        dash: look.dash,
        labelColor: look.labelColor,
        suffix: look.suffix,
        values: rounds.map((r) => byRound.get(r) ?? null),
      };
    });
  return {
    labels: rounds.map((r) => `R${r}`),
    titles: rounds.map((r) => `Ronda ${r} · ${names.get(r) ?? ""}`),
    series: build("position"),
    points: build("total_points"),
  };
}
