// Crónicas del prode. El tono puede exagerar; los números salen de la tabla guardada.

export type Tone = "tradicional" | "equilibrado" | "dramatico" | "brainrot";
export type NewsKind =
  | "opener" | "quiet" | "lead-held" | "lead-change" | "fumble" | "title-fight" | "decider" | "coronation"
  | "comeback" | "washed" | "prime" | "swing" | "drop" | "cook" | "brief";

export interface NewsPoint {
  userId: string;
  round: number;
  race: string;
  position: number;
  points: number;
}

export interface CookHint {
  userId: string;
  detail: string;
}

export interface NewsInput {
  year: number;
  tone: Tone;
  variant: number;
  phrases: string[];
  totalRounds: number;
  finale: boolean;
  names: Record<string, string>;
  history: NewsPoint[];
  cooks: CookHint[];
  predictionsPublic: boolean;
}

export interface NewsBoardRow {
  userId: string;
  name: string;
  position: number;
  points: number;
  delta: number;
  from: number | null;
}

export interface NewsStory {
  id: string;
  round: number;
  race: string;
  kind: NewsKind;
  level: 1 | 2 | 3 | 4;
  kicker: string;
  headline: string;
  body: string;
  facts: string;
  board?: NewsBoardRow[];
}

export interface SeasonNote {
  kicker: string;
  title: string;
  script: boolean;
  text: string;
}

interface Tokens {
  name: string;
  other: string;
  race: string;
  pos: string;
  prev: string;
  pts: string;
  delta: string;
  gap: string;
  gapWas: string;
  streak: string;
}

interface Candidate {
  kind: NewsKind;
  level: 1 | 2 | 3 | 4;
  userId: string;
  otherId: string;
  magnitude: number;
  streak: number;
  gapWas: number;
  cook: string;
}

interface Snap {
  userId: string;
  position: number;
  points: number;
}

interface Round {
  round: number;
  race: string;
  rows: Snap[];
  byId: Map<string, Snap>;
}

const BRAINROT = [
  "turbo washed", "washed", "sacado", "sacked", "cooked", "let him cook",
  "generational fumble", "aura", "masterclass", "fraude", "pecheada",
  "cine absoluto", "se terminó la mentira", "nunca estuvo tan de vuelta", "prime",
];

const BANK: Record<NewsKind, { straight: string[]; sport: string[]; drama: string[]; meme: string[] }> = {
  opener: {
    straight: ["{name} gana la primera fecha del prode", "Arranca el campeonato con {name} en la punta", "{race} abre el prode y {name} sale adelante"],
    sport: ["{name} se queda con el debut", "Primera cita, primera punta: {name}", "{name} pega primero en {race}"],
    drama: ["Se abre el telón y {name} ya quiere la corona", "{name} sale a cazar el título desde el día uno", "El prode nació con dueño: {name}"],
    meme: ["{name} arrancó en modo prime", "Capítulo uno y {name} ya tiene aura", "{name} cocinó la primera fecha"],
  },
  quiet: {
    straight: ["Fecha tranquila: el orden casi no se mueve", "{race} deja la tabla parecida", "Jornada de administración en el prode"],
    sport: ["{race} no alcanza para dar vuelta la tabla", "Se corrió, pero la cima sigue igual", "Una fecha para guardar, no para gritar"],
    drama: ["Calma chicha en el paddock", "El campeonato respira, nadie pega el golpe", "Silencio de boxes después de {race}"],
    meme: ["Fecha modo trámite", "Nadie cooked, nadie sacado: solo se sumó", "El grupo eligió la siesta"],
  },
  "lead-held": {
    straight: ["{name} sigue al frente del prode", "{name} mantiene la punta", "Otra fecha con {name} como líder"],
    sport: ["{name} no suelta el liderazgo", "La punta sigue en el garaje de {name}", "{name} controla la carrera por el título"],
    drama: ["{name} se niega a soltar la corona", "Van {streak} fechas con {name} en el trono", "{name} alarga el reinado"],
    meme: ["{name} sigue en su prime", "Aura intacta: {name} no afloja", "{name} está sacado y la punta lo confirma"],
  },
  "lead-change": {
    straight: ["{name} pasa a liderar el prode", "{other} cede la punta y {name} se pone primero", "Nuevo líder tras {race}: {name}"],
    sport: ["{name} ataca y le quita la punta a {other}", "La cima cambia de manos en {race}", "{name} gana el round y el liderazgo"],
    drama: ["Golpe de estado en el paddock: {name} le saca la corona a {other}", "{other} pierde el trono y el prode se desordena", "Cambio de mando: {name} se queda con la punta"],
    meme: ["Se terminó la mentira: {other} entrega la punta", "{name} está sacado y {other} mira desde atrás", "Pecheada de {other}: la punta cambia de dueño"],
  },
  fumble: {
    straight: ["{other} dilapida una ventaja de {gapWas} puntos", "Se achica una diferencia que parecía cómoda", "{name} alcanza una punta que se le iba a {other}"],
    sport: ["{other} no pudo administrar {gapWas} puntos de ventaja", "La diferencia se evapora en {race}", "{name} caza a {other} cuando el margen era {gapWas} puntos"],
    drama: ["Crónica de una coronación que no llegó", "{other} deja escapar una ventaja que parecía suya", "Se desarma el liderazgo de {other}"],
    meme: ["Generational fumble: a {other} se le escapan {gapWas} puntos", "La pecheada de {other} queda en la historia del grupo", "Sacked: {other} suelta una punta que era un trámite"],
  },
  "title-fight": {
    straight: ["{name} y {other} llegan separados por {gap} puntos", "La punta está apretada: {gap} puntos", "Duelo abierto entre {name} y {other}"],
    sport: ["Guerra de puntos: {name} y {other} no se sueltan", "{gap} puntos separan a los dos de arriba", "El prode se decide entre {name} y {other}"],
    drama: ["Guerra total por la corona", "El campeonato pierde el piloto automático", "{name} y {other}, a {gap} puntos de una final"],
    meme: ["Esto es cine absoluto: {gap} puntos", "Nadie cooked del todo: están pegados", "Final de película entre {name} y {other}"],
  },
  decider: {
    straight: ["La última fecha define el prode", "{name} llega primero a la definición, con {gap} puntos de margen", "Se cierra el campeonato en {race}"],
    sport: ["Una última carrera para definirlo todo", "{race} es la final del prode", "Todo se juega entre {name} y {other}"],
    drama: ["Esto es cine absoluto", "Una fecha para coronar o para llorar", "El título se resuelve en la última vuelta"],
    meme: ["Cine absoluto en la última fecha", "Que alguien corte: esto se define ahora", "Final boss en {race}"],
  },
  coronation: {
    straight: ["{name} llega a {race} con {gap} puntos de margen", "La última fecha no mueve la punta: {name}", "{name} cierra el calendario primero"],
    sport: ["{name} administra {gap} puntos hasta el final", "{other} llega segundo, a {gap} puntos", "Corte de meta con {name} adelante"],
    drama: ["La corona ya tenía dueño: {name}", "{name} baja la bandera con {gap} puntos de margen", "La última fecha confirma lo que la tabla ya decía"],
    meme: ["Nadie le sacó el aura a {name}", "{name} cierra el año en prime", "La pecheada no llegó: siguen {gap} puntos"],
  },
  comeback: {
    straight: ["{name} sale del fondo y trepa a la P{pos}", "{name} corta una racha mala", "Remontada de {name}: de la P{prev} a la P{pos}"],
    sport: ["{name} resucita en la tabla", "De atrás para adelante: {name}", "{name} deja de mirar el prode desde abajo"],
    drama: ["Contra todo pronóstico: {name} vuelve", "Nunca estuvo tan de vuelta", "De los escombros a la P{pos}"],
    meme: ["Nunca estuvo tan de vuelta: {name}", "{name} dejó de estar washed", "Let him cook: {name} sale del pozo"],
  },
  washed: {
    straight: ["{name} encadena fechas para el olvido", "{name} no encuentra el ritmo", "Tres fechas seguidas hacia atrás para {name}"],
    sport: ["La caída de {name} ya es una racha", "{name} pierde terreno fecha tras fecha", "A {name} se le complicó el campeonato"],
    drama: ["La debacle de {name} no encuentra piso", "De candidato a problema: {name}", "Crisis en el garaje de {name}"],
    meme: ["Turbo washed: {name} no levanta", "Sacked: crisis absoluta de {name}", "{name} está cooked y la tabla no miente"],
  },
  prime: {
    straight: ["{name} atraviesa su mejor momento del año", "La mejor posición de {name} llega en {race}", "{name} firma su mejor fecha"],
    sport: ["{name} está en su mejor versión", "Nadie en el grupo frena a {name} esta fecha", "{name} se lleva la actuación de {race}"],
    drama: ["Estamos presenciando el prime de {name}", "{name} está completamente sacado", "Masterclass de {name} en {race}"],
    meme: ["Prime absoluto de {name}", "{name} está sacado, no hay otra palabra", "Masterclass: {name} no afloja"],
  },
  swing: {
    straight: ["{name} es quien más avanza en {race}", "{name} gana {delta} puntos y trepa puestos", "El salto de la fecha es de {name}"],
    sport: ["{name} pega el acelerador", "Fecha grande de {name}: de la P{prev} a la P{pos}", "{name} se mete en la pelea"],
    drama: ["{name} entra como un tiro a la pelea", "La fecha tiene nombre: {name}", "{name} cambia el dibujo del campeonato"],
    meme: ["{name} está sacado esta fecha", "Aura de {name} en {race}", "Dejálo cocinar: {name} sube fuerte"],
  },
  drop: {
    straight: ["{name} retrocede en la tabla", "{name} cae de la P{prev} a la P{pos}", "Fecha negativa para {name}"],
    sport: ["{name} pierde lugares en {race}", "A {name} se le escapa la P{prev}", "{name} cede terreno"],
    drama: ["{name} se cae a pedazos en una sola fecha", "La P{prev} de {name} quedó en el retrovisor", "Golpe duro para {name}"],
    meme: ["{name} la pecheó: de la P{prev} a la P{pos}", "Fraude de fecha para {name}", "{name} quedó cooked en {race}"],
  },
  brief: {
    straight: ["{name} cierra {race} en la P{pos}", "{name} termina la fecha con {pts} puntos", "La fecha de {name}: P{pos}"],
    sport: ["{name} cierra {race} en la P{pos}", "{name} termina la fecha con {pts} puntos", "La fecha de {name}: P{pos}"],
    drama: ["{name} cierra {race} en la P{pos}", "{name} termina la fecha con {pts} puntos", "La fecha de {name}: P{pos}"],
    meme: ["{name} cierra {race} en la P{pos}", "{name} termina la fecha con {pts} puntos", "La fecha de {name}: P{pos}"],
  },
  cook: {
    straight: ["La apuesta distinta de {name} le está rindiendo", "{name} se apartó del grupo y esa diferencia suma", "Una predicción poco elegida le da puntos a {name}"],
    sport: ["{name} cobra una predicción que el resto no hizo", "Lo que parecía arriesgado hoy le suma a {name}", "{name} encuentra puntos donde el grupo no miró"],
    drama: ["El visionario del paddock atiende por {name}", "Lo que parecía una locura hoy es una gran fecha", "{name} se ríe último, con la tabla en la mano"],
    meme: ["Let him cook: la locura de {name} está sumando", "Dejalo cocinar, que {name} la vio", "El grupo fue para un lado. {name} fue para el que suma"],
  },
};

const CLOSERS: Record<"straight" | "sport" | "drama" | "meme", string[]> = {
  straight: ["El resto de la tabla se movió menos.", "Nada de esto cambia el reglamento: son los puntos de la fecha.", "La cuenta sale de la tabla oficial del prode."],
  sport: ["La pelea sigue abierta.", "En este grupo, una fecha pesa.", "El campeonato no perdona un mal domingo."],
  drama: ["El paddock no va a olvidar esta fecha.", "Acá nadie tiene la corona asegurada.", "Esto recién empieza a ponerse serio."],
  meme: ["Cine absoluto, pero con puntos de verdad.", "El grupo puede gritar: la tabla no opina.", "Brainrot aparte, los números están ahí."],
};

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) >>> 0;
  return h;
}

function sign(n: number): string {
  const v = Math.round(n);
  return v > 0 ? `+${v}` : String(v);
}

function fill(template: string, tokens: Tokens): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => tokens[key as keyof Tokens] ?? "");
}

function usable(bank: string[], tokens: Tokens): string[] {
  return bank.filter((line) => [...line.matchAll(/\{(\w+)\}/g)].every((m) => tokens[m[1] as keyof Tokens] !== ""));
}

function styleFor(tone: Tone, level: number, seed: number): "straight" | "sport" | "drama" | "meme" {
  if (tone === "tradicional") return "straight";
  if (tone === "equilibrado") {
    if (level <= 1) return "straight";
    if (level === 2) return "sport";
    if (level === 3) return seed % 3 === 0 ? "meme" : "drama";
    return seed % 2 === 0 ? "meme" : "drama";
  }
  if (tone === "dramatico") {
    if (level <= 1) return "sport";
    if (level === 2) return "drama";
    return seed % 2 === 0 ? "meme" : "drama";
  }
  if (level <= 1) return "sport";
  return "meme";
}

function pickLine(bank: string[], seed: number, banned: Set<string>): string {
  if (!bank.length) return "";
  for (let step = 0; step < bank.length; step++) {
    const line = bank[(seed + step) % bank.length];
    if (!banned.has(line)) return line;
  }
  return bank[seed % bank.length];
}

function kicker(level: number, tone: Tone): string {
  if (level >= 4) return tone === "tradicional" ? "Definición" : "Cine absoluto";
  if (level === 3) return tone === "tradicional" ? "La fecha" : "Edición dramática";
  if (level === 2) return "Movimiento";
  return "Informe";
}

function roundsOf(history: NewsPoint[]): Round[] {
  const map = new Map<number, Round>();
  for (const row of history) {
    let round = map.get(row.round);
    if (!round) {
      round = { round: row.round, race: row.race || `R${row.round}`, rows: [], byId: new Map() };
      map.set(row.round, round);
    }
    if (!round.race && row.race) round.race = row.race;
    const snap = { userId: row.userId, position: row.position, points: Math.round(row.points) };
    round.byId.set(row.userId, snap);
  }
  for (const round of map.values()) round.rows = [...round.byId.values()].sort((a, b) => a.position - b.position || b.points - a.points);
  return [...map.values()].sort((a, b) => a.round - b.round);
}

function leaders(rows: Snap[]): Snap[] {
  if (!rows.length) return [];
  const best = Math.min(...rows.map((r) => r.position));
  return rows.filter((r) => r.position === best);
}

function gapOf(rows: Snap[]): number {
  const top = leaders(rows);
  if (top.length !== 1) return 0;
  const rest = rows.filter((r) => r.userId !== top[0].userId);
  if (!rest.length) return top[0].points;
  return top[0].points - Math.max(...rest.map((r) => r.points));
}

function wasLast(rows: Snap[], id: string): boolean {
  const mine = rows.find((r) => r.userId === id);
  if (!mine) return false;
  return mine.position === Math.max(...rows.map((r) => r.position)) && rows.length > 1;
}

function eventsFor(rounds: Round[], input: NewsInput): { round: Round; prev: Round | null; items: Candidate[] }[] {
  const out: { round: Round; prev: Round | null; items: Candidate[] }[] = [];
  rounds.forEach((round, index) => {
    const prev = index > 0 ? rounds[index - 1] : null;
    const items: Candidate[] = [];
    const nowLeads = new Set(leaders(round.rows).map((r) => r.userId));
    const thenLeads = new Set(prev ? leaders(prev.rows).map((r) => r.userId) : []);
    const gap = gapOf(round.rows);
    const gapWas = prev ? gapOf(prev.rows) : 0;
    const finaleRound = input.finale || round.round >= input.totalRounds;
    const late = input.totalRounds > 0 && round.round / input.totalRounds >= 0.6;

    if (!prev) {
      const leader = leaders(round.rows)[0];
      if (leader) items.push({ kind: "opener", level: 2, userId: leader.userId, otherId: "", magnitude: leader.points, streak: 1, gapWas: 0, cook: "" });
    } else {
      for (const id of nowLeads) {
        if (!thenLeads.has(id)) {
          const fallen = [...thenLeads][0] ?? "";
          items.push({ kind: "lead-change", level: finaleRound ? 4 : 3, userId: id, otherId: fallen, magnitude: 100, streak: 1, gapWas, cook: "" });
        }
      }
      if (gapWas >= 10 && (gap <= 3 || [...thenLeads].some((id) => !nowLeads.has(id)))) {
        const fallen = [...thenLeads][0] ?? "";
        const hunter = leaders(round.rows)[0]?.userId ?? "";
        items.push({ kind: "fumble", level: gapWas >= 15 || finaleRound ? 4 : 3, userId: hunter, otherId: fallen, magnitude: 200 + gapWas, streak: 0, gapWas, cook: "" });
      }
      if (round.rows.length > 1 && gap <= 8 && (late || finaleRound)) {
        const [a, b] = round.rows;
        items.push({ kind: finaleRound ? "decider" : "title-fight", level: finaleRound || gap <= 3 ? 4 : 3, userId: a.userId, otherId: b.userId, magnitude: 50 - gap, streak: 0, gapWas, cook: "" });
      } else if (finaleRound && round.rows.length > 1 && gap > 8) {
        const [a, b] = round.rows;
        items.push({ kind: "coronation", level: 3, userId: a.userId, otherId: b.userId, magnitude: 80, streak: 0, gapWas, cook: "" });
      }
      let streak = 0;
      if (nowLeads.size === 1) {
        const id = [...nowLeads][0];
        for (let i = index; i >= 0; i--) {
          const tops = leaders(rounds[i].rows);
          if (tops.length === 1 && tops[0].userId === id) streak++;
          else break;
        }
        if (thenLeads.size === 1 && thenLeads.has(id) && streak >= 2) {
          items.push({ kind: "lead-held", level: streak >= 5 ? 3 : streak >= 3 ? 2 : 1, userId: id, otherId: "", magnitude: streak, streak, gapWas, cook: "" });
        }
      }
      for (const row of round.rows) {
        const before = prev.byId.get(row.userId);
        if (!before) continue;
        const climbed = before.position - row.position;
        const dropped = row.position - before.position;
        let badRun = 0;
        if (dropped > 0) {
          badRun = 1;
          let cursor = before;
          for (let i = index - 2; i >= 0; i--) {
            const older = rounds[i].byId.get(row.userId);
            if (!older || cursor.position <= older.position) break;
            badRun++;
            cursor = older;
          }
        }
        let buried = 0;
        for (let i = index - 1; i >= 0; i--) {
          if (!wasLast(rounds[i].rows, row.userId)) break;
          buried++;
        }
        if (buried >= 2 && climbed >= 2) {
          items.push({ kind: "comeback", level: buried >= 4 || row.position <= 3 ? 4 : 3, userId: row.userId, otherId: "", magnitude: climbed + buried, streak: buried, gapWas, cook: "" });
        } else if (badRun >= 3) {
          items.push({ kind: "washed", level: badRun >= 4 ? 4 : 3, userId: row.userId, otherId: "", magnitude: badRun, streak: badRun, gapWas, cook: "" });
        }
        const earlier = rounds.slice(0, index).map((r) => r.byId.get(row.userId)?.position).filter((n): n is number => n != null);
        const bestEver = earlier.length ? Math.min(...earlier) : 99;
        if (climbed >= 2 && row.position < bestEver) {
          items.push({ kind: "prime", level: climbed >= 4 || nowLeads.has(row.userId) ? 3 : 2, userId: row.userId, otherId: "", magnitude: climbed, streak: 0, gapWas, cook: "" });
        }
        if (climbed >= 2) items.push({ kind: "swing", level: climbed >= 4 ? 3 : 2, userId: row.userId, otherId: "", magnitude: climbed, streak: 0, gapWas, cook: "" });
        if (dropped >= 2) items.push({ kind: "drop", level: dropped >= 4 || (before.position === 1 && dropped >= 2) ? 3 : 2, userId: row.userId, otherId: "", magnitude: dropped, streak: 0, gapWas, cook: "" });
      }
    }

    if (input.predictionsPublic && index === rounds.length - 1) {
      for (const cook of input.cooks) {
        const row = round.byId.get(cook.userId);
        const before = prev?.byId.get(cook.userId);
        const improved = !before || row && (row.position < before.position || row.points > before.points);
        if (!row || !improved || !cook.detail.trim()) continue;
        const existing = items.find((item) => item.userId === cook.userId && item.level >= 2);
        if (existing) existing.cook = cook.detail.trim();
        else items.push({ kind: "cook", level: 3, userId: cook.userId, otherId: "", magnitude: 40, streak: 0, gapWas, cook: cook.detail.trim() });
      }
    }

    if (!items.some((item) => item.level >= 2) && prev) {
      const leader = leaders(round.rows)[0];
      if (leader) items.push({ kind: "quiet", level: 1, userId: leader.userId, otherId: "", magnitude: 1, streak: 0, gapWas, cook: "" });
    }
    out.push({ round, prev, items });
  });
  return out;
}

function orderLine(round: Round, names: Record<string, string>): string {
  return round.rows.map((r) => `${names[r.userId] || "Participante"} P${r.position} (${r.points} pts)`).join(", ") + ".";
}

function moveLine(round: Round, prev: Round | null, item: Candidate, names: Record<string, string>, tokens: Tokens): string {
  const row = round.byId.get(item.userId);
  const from = prev?.byId.get(item.userId);
  const who = names[item.userId] || tokens.name;
  if (!from || !row) return `${who} está en la P${tokens.pos} con ${tokens.pts} puntos.`;
  if (from.position === row.position) return `${who} se mantiene en la P${row.position} y lleva ${tokens.pts} puntos (${tokens.delta} en ${tokens.race}).`;
  return `${who} pasó de la P${from.position} a la P${row.position} y lleva ${tokens.pts} puntos (${tokens.delta} en ${tokens.race}).`;
}

function rangeLine(rounds: Round[], index: number, userId: string, name: string): string {
  const seen = rounds.slice(0, index + 1).map((r) => r.byId.get(userId)?.position).filter((n): n is number => n != null);
  if (seen.length < 2) return "";
  const best = Math.min(...seen);
  const worst = Math.max(...seen);
  let led = 0;
  for (const round of rounds.slice(0, index + 1)) {
    const tops = leaders(round.rows);
    if (tops.length === 1 && tops[0].userId === userId) led++;
  }
  const span = best === worst ? `${name} lleva todas las fechas en la P${best}.` : `En lo que va del campeonato, ${name} se movió entre la P${best} y la P${worst}.`;
  return led >= 2 ? `${span} Fue líder único en ${led} de ${index + 1} fechas.` : span;
}

function chronicle(round: Round, prev: Round | null, item: Candidate, tokens: Tokens, rounds: Round[], index: number, closer: string): string {
  const sentences: string[] = [];
  const now = gapOf(round.rows);
  const tied = leaders(round.rows).length !== 1;
  if (prev) {
    const was = gapOf(prev.rows);
    if (tied) sentences.push("La punta quedó empatada.");
    else if (was !== now) sentences.push(`La diferencia en la punta pasó de ${was} a ${now} puntos.`);
    else sentences.push(`La diferencia en la punta se mantiene en ${now} puntos.`);
  } else {
    sentences.push(tied ? "La primera fecha abre con la punta empatada." : `La primera diferencia del año es de ${now} puntos.`);
  }
  if (item.streak >= 2) sentences.push(`${tokens.name} lleva ${item.streak} fechas consecutivas en la punta.`);
  const span = rangeLine(rounds, index, item.userId, tokens.name);
  if (span) sentences.push(span);
  if (item.cook) sentences.push(item.cook);
  if (closer) sentences.push(closer);
  return sentences.join(" ");
}

function factsFor(kind: NewsKind, round: Round, prev: Round | null, item: Candidate, names: Record<string, string>, tokens: Tokens): string {
  if (kind === "quiet" || kind === "opener") return orderLine(round, names);
  const move = moveLine(round, prev, item, names, tokens);
  if (kind === "brief") return move;
  const gap = leaders(round.rows).length === 1 ? `La diferencia en la punta es de ${tokens.gap} puntos.` : "La punta está empatada.";
  const extra = item.cook ? ` ${item.cook}` : "";
  if (kind === "fumble") return `${tokens.other || "El líder"} llegó a esta fecha con ${tokens.gapWas} puntos de ventaja. ${move} ${gap}${extra}`;
  if (kind === "title-fight" || kind === "decider" || kind === "coronation") return `${tokens.name} y ${tokens.other} están a ${tokens.gap} puntos. ${orderLine(round, names)}`;
  return `${move} ${gap}${extra}`;
}

function boardOf(round: Round, prev: Round | null, names: Record<string, string>): NewsBoardRow[] {
  return round.rows.map((row) => {
    const before = prev?.byId.get(row.userId);
    return {
      userId: row.userId,
      name: names[row.userId] || "Participante",
      position: row.position,
      points: row.points,
      delta: before ? row.points - before.points : row.points,
      from: before ? before.position : null,
    };
  });
}

function renderOne(round: Round, prev: Round | null, item: Candidate, input: NewsInput, banned: Set<string>, rounds: Round[], index: number, lead: boolean): NewsStory {
  const name = input.names[item.userId] || "Participante";
  const other = item.otherId ? input.names[item.otherId] || "el resto" : "";
  const row = round.byId.get(item.userId);
  const before = prev?.byId.get(item.userId);
  const delta = row && before ? row.points - before.points : row?.points ?? 0;
  const tokens: Tokens = {
    name,
    other,
    race: round.race,
    pos: String(row?.position ?? ""),
    prev: String(before?.position ?? ""),
    pts: String(row?.points ?? ""),
    delta: sign(delta),
    gap: String(gapOf(round.rows)),
    gapWas: item.gapWas ? String(item.gapWas) : "",
    streak: item.streak ? String(item.streak) : "",
  };
  const seed = hash(`${input.year}:${round.round}:${item.kind}:${item.userId}:${input.variant}:${input.tone}`);
  const style = item.kind === "brief" ? "straight" : styleFor(input.tone, item.level, seed);
  const bank = usable(BANK[item.kind][style], tokens);
  const fallback = usable(BANK[item.kind].straight, tokens);
  const source = bank.length ? bank : fallback;
  const chosen = source.length ? pickLine(source, seed, banned) : "{name} en la P{pos}";
  banned.add(chosen);
  const headline = fill(chosen, tokens);
  const openFight = item.kind === "title-fight" || (item.kind === "decider" && gapOf(round.rows) <= 8);
  const closers = [
    ...CLOSERS[style].filter((line) => openFight || (!line.includes("corona asegurada") && !line.includes("pelea sigue abierta"))),
    ...(style === "meme" ? input.phrases : []),
  ];
  const closer = fill(pickLine(usable(closers, tokens), seed >>> 3, new Set()), tokens);
  const facts = factsFor(item.kind, round, prev, item, input.names, tokens);
  const span = item.kind === "brief" ? rangeLine(rounds, index, item.userId, name) : "";
  const body = item.kind === "brief"
    ? span || (prev ? `${name} no cambia el relato de la punta en esta fecha.` : `${name} entra a la tabla en la primera fecha.`)
    : chronicle(round, prev, item, tokens, rounds, index, closer);
  return {
    id: `${round.round}:${item.kind}:${item.userId || "tabla"}`,
    round: round.round,
    race: round.race,
    kind: item.kind,
    level: item.level,
    kicker: item.kind === "brief" ? "También en la fecha" : kicker(item.level, input.tone),
    headline,
    body,
    facts,
    board: lead ? boardOf(round, prev, input.names) : undefined,
  };
}

function choose(items: Candidate[]): Candidate[] {
  const sorted = [...items].sort((a, b) => b.level - a.level || b.magnitude - a.magnitude);
  const picked: Candidate[] = [];
  const seen = new Set<string>();
  for (const item of sorted) {
    const key = item.userId || item.kind;
    if (seen.has(key) && item.kind !== "title-fight" && item.kind !== "decider" && item.kind !== "coronation") continue;
    if (picked.some((p) => (p.kind === "fumble" || p.kind === "lead-change") && (item.kind === "title-fight" || item.kind === "lead-change" || item.kind === "decider" || item.kind === "coronation"))) continue;
    if (picked.some((p) => p.kind === item.kind && p.userId === item.userId)) continue;
    picked.push(item);
    if (item.userId) seen.add(item.userId);
    if (picked.length === 3) break;
    if (picked[0].level === 1) break;
  }
  return picked.length ? picked : sorted.slice(0, 1);
}

export function generateNews(input: NewsInput): NewsStory[] {
  const phrases = input.phrases.map((p) => p.trim()).filter(Boolean).slice(0, 24);
  const clean: NewsInput = { ...input, phrases, variant: Math.max(0, input.variant) };
  const rounds = roundsOf(input.history);
  const banned = new Set<string>();
  const blocks = eventsFor(rounds, clean);
  const issues: NewsStory[][] = [];
  for (let index = 0; index < rounds.length; index++) {
    const round = rounds[index];
    const prev = index > 0 ? rounds[index - 1] : null;
    const block = blocks[index];
    const picked = choose(block.items);
    const featured = new Set(picked.map((item) => item.userId).filter(Boolean));
    const briefs: Candidate[] = round.rows.filter((row) => !featured.has(row.userId)).map((row) => ({
      kind: "brief",
      level: 1,
      userId: row.userId,
      otherId: "",
      magnitude: 0,
      streak: 0,
      gapWas: prev ? gapOf(prev.rows) : 0,
      cook: "",
    }));
    const batch = [...picked, ...briefs];
    issues.push(batch.map((item, order) => renderOne(round, block.prev, item, clean, banned, rounds, index, order === 0)));
  }
  return issues.reverse().flat();
}

export function seasonNotes(input: NewsInput): SeasonNote[] {
  const rounds = roundsOf(input.history);
  const last = rounds[rounds.length - 1];
  if (!last) return [];
  const name = (id: string) => input.names[id] || "Participante";
  const leader = leaders(last.rows)[0];
  const ledCount = new Map<string, number>();
  let streak = { id: "", n: 0 };
  let bestStreak = { id: "", n: 0 };
  let tight = { gap: Number.POSITIVE_INFINITY, race: "", leader: "", second: "" };
  let jump = { delta: 0, id: "", race: "", points: 0 };
  rounds.forEach((round, index) => {
    const tops = leaders(round.rows);
    if (tops.length === 1) {
      ledCount.set(tops[0].userId, (ledCount.get(tops[0].userId) ?? 0) + 1);
      streak = streak.id === tops[0].userId ? { id: streak.id, n: streak.n + 1 } : { id: tops[0].userId, n: 1 };
      if (streak.n > bestStreak.n) bestStreak = { ...streak };
      const gap = gapOf(round.rows);
      const second = round.rows.find((row) => row.userId !== tops[0].userId);
      if (index > 0 && second && gap < tight.gap) tight = { gap, race: round.race, leader: tops[0].userId, second: second.userId };
    } else streak = { id: "", n: 0 };
    if (index === 0) return;
    const prev = rounds[index - 1];
    for (const row of round.rows) {
      const before = prev.byId.get(row.userId);
      if (!before) continue;
      const delta = row.points - before.points;
      if (delta > jump.delta) jump = { delta, id: row.userId, race: round.race, points: row.points };
    }
  });
  const most = [...ledCount.entries()].sort((a, b) => b[1] - a[1])[0];
  const gap = gapOf(last.rows);
  const tied = leaders(last.rows).length !== 1;
  const notes: SeasonNote[] = [];
  if (leader) {
    notes.push({
      kicker: "La punta hoy",
      title: name(leader.userId),
      script: true,
      text: tied ? `La punta está empatada en ${leader.points} puntos.` : `P${leader.position} con ${leader.points} puntos. La diferencia con el segundo es de ${gap}.`,
    });
  }
  if (most) {
    notes.push({
      kicker: "Más fechas al frente",
      title: name(most[0]),
      script: true,
      text: `Lideró ${most[1]} de ${rounds.length} fechas.`,
    });
  }
  notes.push({
    kicker: "Racha más larga",
    title: bestStreak.n >= 2 ? `${bestStreak.n} fechas` : "Sin racha",
    script: false,
    text: bestStreak.n >= 2
      ? `${name(bestStreak.id)} encadenó ${bestStreak.n} fechas consecutivas en la punta.${tight.gap < Number.POSITIVE_INFINITY ? ` La diferencia más chica del año fue de ${tight.gap} puntos, en ${tight.race}.` : ""}`
      : `Nadie sostuvo la punta dos fechas seguidas.${tight.gap < Number.POSITIVE_INFINITY ? ` La diferencia más chica fue de ${tight.gap} puntos, en ${tight.race}.` : ""}`,
  });
  notes.push({
    kicker: "Mejor suma de una fecha",
    title: jump.delta > 0 ? `+${jump.delta}` : "A la espera",
    script: false,
    text: jump.delta > 0
      ? `${name(jump.id)} sumó ${jump.delta} puntos en ${jump.race} y quedó con ${jump.points}.`
      : "Con una sola fecha todavía no hay una suma para comparar.",
  });
  return notes;
}

export function containsBrainrot(text: string): boolean {
  const hay = text.toLowerCase();
  return BRAINROT.some((word) => new RegExp(`(?:^|[^a-záéíóúüñ])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^a-záéíóúüñ])`, "i").test(hay));
}

export const TONE_LABEL: Record<Tone, string> = {
  tradicional: "Periodismo tradicional",
  equilibrado: "Equilibrado",
  dramatico: "Dramático",
  brainrot: "Turbo brainrot",
};
