import type { Tone } from "./news";
import { must, sb } from "./sb";

export interface NewsDesk {
  tone: Tone;
  variant: number;
  phrases: string[];
}

export interface NewsEdit {
  story_id: string;
  headline: string;
  body: string;
}

const TONES: Tone[] = ["tradicional", "equilibrado", "dramatico", "brainrot"];

export async function loadDesk(season: number): Promise<NewsDesk> {
  const row = must(await sb.from("news_desk").select("tone, variant, phrases").eq("season", season).maybeSingle()) as { tone?: string; variant?: number; phrases?: unknown } | null;
  const tone = TONES.includes(row?.tone as Tone) ? (row!.tone as Tone) : "equilibrado";
  const phrases = Array.isArray(row?.phrases) ? row.phrases.filter((p): p is string => typeof p === "string" && p.trim().length > 0) : [];
  return { tone, variant: Number(row?.variant) || 0, phrases };
}

export async function loadEdits(season: number): Promise<NewsEdit[]> {
  return must(await sb.from("news_edits").select("story_id, headline, body").eq("season", season)) as NewsEdit[];
}

export async function saveDesk(season: number, desk: NewsDesk): Promise<void> {
  must(await sb.from("news_desk").upsert({ season, tone: desk.tone, variant: desk.variant, phrases: desk.phrases, updated_at: new Date().toISOString() }));
}

export async function saveEdit(season: number, storyId: string, headline: string, body: string): Promise<void> {
  must(await sb.from("news_edits").upsert({ season, story_id: storyId, headline, body }));
}

export async function dropEdit(season: number, storyId: string): Promise<void> {
  must(await sb.from("news_edits").delete().eq("season", season).eq("story_id", storyId));
}

export async function dropEdits(season: number): Promise<void> {
  must(await sb.from("news_edits").delete().eq("season", season));
}
