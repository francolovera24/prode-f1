import { buildPaddock, mostDivisive, spotlight } from "./paddock.ts";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}
function close(n: number, want: number, msg: string) {
  if (Math.abs(n - want) > 0.001) throw new Error(`${msg}: ${n} ≠ ${want}`);
}

const drivers = ["A", "B", "C", "D"];
const teams = ["T1", "T2"];
const base = {
  participantCount: 3,
  driverIds: drivers,
  teamIds: teams,
  raceCount: 4,
  actuals: { drivers: {} as Record<string, { position: number; wins: number }>, teams: {} },
};
const ballots = [
  { userId: "u1", drivers: { order: ["A", "B", "C", "D"], wins: { A: 4, B: 0, C: 0, D: 0 }, x2: "A" }, teams: { order: ["T1", "T2"], wins: { T1: 4, T2: 0 }, x2: "T1" } },
  { userId: "u2", drivers: { order: ["A", "C", "B", "D"], wins: { A: 2, C: 2, B: 0, D: 0 }, x2: "C" }, teams: { order: ["T1", "T2"], wins: { T1: 2, T2: 2 }, x2: "T1" } },
  { userId: "u3", drivers: { order: ["B", "A", "D", "C"], wins: { B: 3, A: 1, D: 0, C: 0 }, x2: "B" }, teams: { order: ["T2", "T1"], wins: { T2: 3, T1: 1 }, x2: "T2" } },
];

const board = buildPaddock({ ...base, ballots });
const A = board.drivers.find((r) => r.ref === "A")!;
close(A.avgPos!, 4 / 3, "promedio de A");
assert(A.modePos.join() === "1", "moda de A");
assert(A.modePosCount === 2, "la moda de A la eligieron 2");
assert(A.winsSplit, "las victorias de A no tienen mayoría");
close(A.championPct, (2 / 3) * 100, "campeón A");
close(A.podiumPct, 100, "podio A");
close(A.x2Pct, (1 / 3) * 100, "x2 A");
close(A.consensusPct, (2 / 3) * 100, "consenso A");
assert(board.drivers.map((r) => r.ref).join() === "A,B,C,D", "orden colectivo");
const cell = A.cells.find((c) => c.position === 1)!;
assert(cell.userIds.slice().sort().join() === "u1,u2", "mapa P1 de A");
close(cell.pct, (2 / 3) * 100, "porcentaje de la celda");

const gapU3 = board.gaps.find((g) => g.userId === "u3" && g.ref === "A" && g.field === "position")!;
close(gapU3.othersMean!, 1, "el promedio de A para u3 no incluye a u3");
const gapU1 = board.gaps.find((g) => g.userId === "u1" && g.ref === "A" && g.field === "position")!;
close(gapU1.othersMean!, 1.5, "el promedio de A para u1 excluye a u1");

const wider = buildPaddock({ ...base, participantCount: 4, ballots });
close(wider.drivers.find((r) => r.ref === "A")!.championPct, 50, "el denominador es la cantidad habilitada");
assert(wider.missing === 1, "falta una boleta");

const solo = buildPaddock({ ...base, participantCount: 1, ballots: ballots.slice(0, 1) });
assert(solo.risk[0].index == null, "con una persona no hay índice");
assert(solo.drivers[0].championPct === 100, "un solo voto es el 100%");

const spot = spotlight(board.calls);
assert(spot.popular != null && spot.popular.userIds.length === 3 && spot.popular.ref === "D" && spot.popular.field === "wins", "la más popular es la que repiten los tres");
assert(spot.lonely != null && spot.lonely.userIds.length === 1, "la más solitaria es única");

const div = mostDivisive(board.drivers);
assert(div != null && div.posStdev! > 0, "hay un piloto divisivo");
const std = board.drivers.map((r) => r.posStdev ?? 0);
assert(div != null && div.posStdev === Math.max(...std), "el divisivo es el de mayor desvío");

const withResult = buildPaddock({
  ...base,
  ballots,
  actuals: {
    drivers: { A: { position: 4, wins: 0 }, D: { position: 1, wins: 4 }, B: { position: 2, wins: 0 }, C: { position: 3, wins: 0 } },
    teams: {},
  },
});
const dRow = withResult.reality.find((r) => r.ref === "D")!;
assert(dRow.posGap >= 2, "D supera lo que el grupo esperaba");
const aRow = withResult.reality.find((r) => r.ref === "A")!;
assert(aRow.posGap <= -2, "A queda por debajo de lo esperado");
const hit = withResult.against.find((r) => r.userId === "u1" && r.ref === "D");
assert(!hit, "u1 no acertó la P1 de D");
const upset = withResult.against.find((r) => r.ref === "A" && r.actualPos === 4);
assert(upset == null || upset.ownPos === 4, "quien acierta contra el grupo tiene el puesto real");

const riskHit = buildPaddock({
  ...base,
  ballots: [
    ballots[0],
    ballots[1],
    { userId: "u3", drivers: { order: ["B", "C", "D", "A"], wins: { B: 4, A: 0, C: 0, D: 0 }, x2: "B" }, teams: ballots[2].teams },
  ],
  actuals: { drivers: { A: { position: 4, wins: 0 } }, teams: {} },
});
const brave = riskHit.against.find((r) => r.userId === "u3" && r.ref === "A");
assert(brave?.risky === true && brave.closerBy > 0, "u3 se apartó y quedó más cerca que el resto");

const indexes = board.risk.map((r) => r.index);
assert(indexes.every((n) => n != null && n >= 0 && n <= 100), "el índice queda entre 0 y 100");

console.log("paddock ok");
