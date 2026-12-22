import rawData from "@/data/clips.json";
import type { Category, Clip, Difficulty, DubLine } from "@/lib/types";
import { clipCast } from "@/lib/utils";

interface RawRecord {
  id: string;
  title: string;
  duration: number;
  creator: string;
  videoUrl: string;
  coverUrl: string;
  sourceUrl: string;
  characters?: string[];
  lines: DubLine[];
}

const CATEGORY_RULES: Array<[Category, RegExp]> = [
  ["Anime", /anime|toji|gojo|naruto|goku|jujutsu|one piece|sasuke|fnaf/i],
  ["Oyun", /valorant|minecraft|csgo|cs2|gta|fortnite|oyun|pubg|lol\b|league of legends|lolmoments/i],
  ["Film/Dizi", /ezel|kurtlar|s[ıi]f[ıi]r\s?bir|01 adana|adana|çukur|cukur|dizi|film|sezon|b[öo]l[üu]m|prens|wolf of wall street|yahşi batı|keloğlan|küfürbaz/i],
  ["Viral", /vine|shorts|tiktok|ssstik|viral|reels|cover/i],
];

function pickCategory(title: string, lines: DubLine[]): Category {
  const haystack = `${title} ${lines.map((line) => line.text).join(" ").slice(0, 600)}`;
  return CATEGORY_RULES.find(([, pattern]) => pattern.test(haystack))?.[0] ?? "Komedi";
}

function pickDifficulty(duration: number, lineCount: number): Difficulty {
  if (duration <= 20 && lineCount <= 8) return "Kolay";
  if (duration <= 45) return "Orta";
  return "Zor";
}

function toClip(record: RawRecord): Clip | null {
  if (!/^[a-f0-9]{16,40}$/i.test(record.id)) return null;
  if (!Array.isArray(record.lines) || record.lines.length === 0) return null;
  // Source scripts sometimes list lines out of order; the studio numbers and plays them in array order.
  const lines = [...record.lines].sort((a, b) => a.start - b.start || a.end - b.end);
  const characters = clipCast({ characters: record.characters, lines });
  return {
    id: `dsn-${record.id}`,
    title: record.title.trim().slice(0, 120),
    category: pickCategory(record.title, lines),
    description: record.creator
      ? `${record.creator} tarafından paylaşılan orijinal sahne. Replikler hazır, dublajı sen yap.`
      : "Orijinal sahne. Replikler hazır, dublajı sen yap.",
    videoUrl: record.videoUrl,
    coverUrl: record.coverUrl,
    duration: record.duration,
    difficulty: pickDifficulty(record.duration, lines.length),
    lines,
    characters,
    segmentCount: record.lines.length,
    speakerCount: characters.length,
    analyzed: false,
    origin: "ornek",
    credit: `Dublasana · ${record.sourceUrl}`,
  };
}

let cached: Clip[] | null = null;

export function getDublasanaClips(): Clip[] {
  if (cached) return cached;
  cached = (rawData.records as RawRecord[]).flatMap((record) => {
    const clip = toClip(record);
    return clip ? [clip] : [];
  });
  return cached;
}

export function getDublasanaClip(id: string): Clip | undefined {
  return getDublasanaClips().find((clip) => clip.id === id);
}
