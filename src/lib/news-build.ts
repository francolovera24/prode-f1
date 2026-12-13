import { confirmedIds, driverLabel, isOpen, loadPaddock, validRaces, type SeasonData } from "./data";
import { generateNews, seasonNotes, type NewsStory, type SeasonNote } from "./news";
import { loadDesk, loadEdits, type NewsDesk } from "./news-store";
import { buildPaddock } from "./paddock";

export interface PublishedStory extends NewsStory {
  edited: boolean;
}

export async function seasonStories(d: SeasonData): Promise<{ desk: NewsDesk; stories: PublishedStory[]; notes: SeasonNote[] }> {
  const year = d.season.year;
  const [desk, edits] = await Promise.all([loadDesk(year), loadEdits(year)]);
  const names: Record<string, string> = {};
  for (const id of new Set(d.history.map((h) => h.user_id))) names[id] = d.profiles.get(id)?.display_name?.trim() || "Participante";
  const edited = new Map(edits.map((e) => [e.story_id, e]));
  const input = {
    year,
    tone: desk.tone,
    variant: desk.variant,
    phrases: desk.phrases,
    totalRounds: validRaces(d.races).length,
    finale: d.season.status === "finalizada",
    names,
    history: d.history.map((h) => ({ userId: h.user_id, round: h.round, race: h.race_name || `R${h.round}`, position: h.position, points: h.total_points })),
    cooks: await cookHints(d, names),
    predictionsPublic: !isOpen(d),
  };
  const stories = generateNews(input).map((story) => {
    const custom = edited.get(story.id);
    return custom ? { ...story, headline: custom.headline, body: custom.body, edited: true } : { ...story, edited: false };
  });
  return { desk, stories, notes: seasonNotes(input) };
}

async function cookHints(d: SeasonData, names: Record<string, string>) {
  if (isOpen(d)) return [];
  const confirmed = new Set(confirmedIds(d));
  const rows = await loadPaddock(d.season.year);
  const pack = (kind: "driver" | "team") => Object.fromEntries(d.standings.filter((s) => s.kind === kind).map((s) => [s.entry, { position: s.position, wins: Number(s.wins) || 0 }]));
  const board = buildPaddock({
    ballots: rows.filter((r) => confirmed.has(r.user_id)).map((r) => ({ userId: r.user_id, drivers: r.drivers ?? { order: [] }, teams: r.teams ?? { order: [] } })),
    participantCount: confirmed.size,
    driverIds: d.drivers.map((x) => String(x.driver_number)),
    teamIds: d.teams.map((t) => t.name),
    raceCount: validRaces(d.races).length,
    actuals: { drivers: pack("driver"), teams: pack("team") },
  });
  const best = new Map<string, { ref: string; own: number; others: number; closer: number }>();
  for (const hit of board.against) {
    if (!hit.risky || hit.category !== "drivers") continue;
    const prev = best.get(hit.userId);
    if (!prev || hit.closerBy > prev.closer) best.set(hit.userId, { ref: hit.ref, own: hit.ownPos, others: hit.othersMean, closer: hit.closerBy });
  }
  return [...best.entries()].map(([userId, hit]) => {
    const rounded = Math.round(hit.others * 10) / 10;
    const around = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
    return { userId, detail: `${names[userId] || "Alguien"} ubicó a ${driverLabel(d.drivers, hit.ref).name} en la P${hit.own} y el resultado va ahí. El resto lo tenía alrededor de la P${around}.` };
  });
}
