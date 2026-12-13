import { containsBrainrot, generateNews, seasonNotes, type NewsPoint } from "./news.ts";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

const names = { a: "Ana", b: "Beto", c: "Ciro" };
const race = ["", "Bahrein", "Arabia", "Australia", "Japon"];
const table: [number, string, number, number][] = [
  [1, "a", 1, 10], [1, "b", 2, 6], [1, "c", 3, 2],
  [2, "a", 1, 16], [2, "b", 2, 10], [2, "c", 3, 4],
  [3, "a", 1, 20], [3, "b", 2, 14], [3, "c", 3, 6],
  [4, "b", 1, 40], [4, "a", 2, 24], [4, "c", 3, 8],
];
const history: NewsPoint[] = table.map(([round, userId, position, points]) => ({ userId, round, race: race[round], position, points }));

const base = { year: 2028, variant: 0, phrases: ["esto es un cierre propio"], totalRounds: 8, finale: false, names, history, cooks: [], predictionsPublic: false };

const calm = generateNews({ ...base, tone: "tradicional" });
const blob = calm.map((s) => `${s.headline} ${s.body} ${s.facts}`).join("\n");
assert(!containsBrainrot(blob), "el modo tradicional se fue de tono");
assert(!/churri|juampi|manu|ferra/i.test(blob), "apareció un nombre que no está en la tabla");
assert(blob.includes("Beto pasó de la P2 a la P1"), "el cambio de punta no tiene los puestos reales");
assert(blob.includes("40 puntos"), "faltan los puntos reales");
assert(blob.includes("Ana"), "falta la líder anterior");
const held = calm.filter((s) => s.kind === "lead-held");
assert(held.length >= 2, "no marcó la racha en la punta");
assert(held[0].headline !== held[1].headline, "repitió el mismo titular en fechas seguidas");
assert(calm.some((s) => s.kind === "lead-change" && s.level >= 3), "cambiar de líder quedó chico");
assert(calm.every((s) => s.level < 4 || s.kicker !== "Cine absoluto"), "el modo serio no grita cine");

const loud = generateNews({ ...base, tone: "brainrot" });
assert(containsBrainrot(loud.map((s) => s.headline).join(" ")), "el modo turbo no usó ni una expresión cuando el líder cambió");
assert(loud.some((s) => s.facts.includes("40 puntos")), "el chiste se comió los puntos");

const other = generateNews({ ...base, tone: "tradicional", variant: 4 });
assert(other.some((s, i) => s.headline !== calm[i]?.headline), "regenerar no cambia ningún titular");

const hidden = generateNews({ ...base, tone: "dramatico", predictionsPublic: false, cooks: [{ userId: "b", detail: "Su apuesta rara por un piloto se está cumpliendo." }] });
assert(!hidden.some((s) => s.facts.includes("apuesta rara")), "filtró una predicción con las inscripciones abiertas");

const shown = generateNews({ ...base, tone: "dramatico", predictionsPublic: true, cooks: [{ userId: "b", detail: "Su apuesta rara por un piloto se está cumpliendo." }] });
assert(shown.some((s) => s.facts.includes("apuesta rara")), "no contó la predicción que sí se puede publicar");

const tiny = generateNews({
  ...base,
  tone: "brainrot",
  history: [
    { userId: "a", round: 1, race: "Bahrein", position: 1, points: 8 },
    { userId: "b", round: 1, race: "Bahrein", position: 2, points: 7 },
    { userId: "a", round: 2, race: "Arabia", position: 1, points: 9 },
    { userId: "b", round: 2, race: "Arabia", position: 2, points: 8 },
  ],
});
assert(tiny.every((s) => s.level <= 2), "un punto de diferencia no puede ser cine");

const round4 = calm.filter((s) => s.round === 4);
const lead4 = round4.find((s) => s.board);
assert(!!lead4, "la edición no trae la tabla");
assert(lead4!.board!.length === 3, "la tabla no tiene a los tres");
assert(lead4!.body.length > lead4!.facts.length, "la crónica sigue siendo una sola cifra");
assert(["Ana", "Beto", "Ciro"].every((name) => round4.some((s) => `${s.headline} ${s.body} ${s.facts}`.includes(name))), "alguien del grupo no aparece en la fecha");
const notes = seasonNotes({ ...base, tone: "tradicional" });
assert(notes.length === 4, "el frente del diario no tiene las cuatro placas");
assert(notes.some((n) => n.text.includes("40") || n.title.includes("Beto")), "el frente no usa la tabla real");
assert(!containsBrainrot(notes.map((n) => `${n.title} ${n.text}`).join(" ")), "el frente se fue de tono");

console.log("news ok");
