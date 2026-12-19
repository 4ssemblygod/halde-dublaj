import rawData from "@/data/clips.json";
import type { Category, Clip, Difficulty } from "@/lib/types";

interface RawRecord {
  title: string;
  videoUrl: string;
  coverUrl: string;
  description: string;
  duration: string;
  sourceUrl: string;
  credit: string;
}

const CATEGORY_RULES: Array<[Category, RegExp]> = [
  ["Anime", /anime|toji|gojo|naruto|goku|jujutsu|one piece|sasuke/i],
  ["Oyun", /valorant|minecraft|csgo|cs2|gta|fortnite|oyun|pubg|lol\b/i],
  ["Film/Dizi", /ezel|kurtlar|s[ıi]f[ıi]r\s?bir|01 adana|adana|çukur|cukur|dizi|film|sezon|b[öo]l[üu]m|ramiz|prens/i],
  ["Viral", /vine|shorts|tiktok|ssstik|viral|reels/i],
];

function parseDuration(value: string): number {
  const match = /^PT(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value);
  if (!match) return 30;
  const total = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
  return total > 0 ? total : 30;
}

function pickCategory(title: string): Category {
  return CATEGORY_RULES.find(([, pattern]) => pattern.test(title))?.[0] ?? "Komedi";
}

function pickDifficulty(duration: number): Difficulty {
  if (duration <= 20) return "Kolay";
  if (duration <= 45) return "Orta";
  return "Zor";
}

function uploaderOf(description: string): string | null {
  const match = /sahnesinin (.+?) tarafından/.exec(description);
  return match ? match[1] : null;
}

function toClip(record: RawRecord): Clip | null {
  const slug = record.sourceUrl.split("/").pop();
  if (!slug) return null;
  const duration = parseDuration(record.duration);
  const uploader = uploaderOf(record.description);
  return {
    id: `dsn-${slug}`.slice(0, 120).replace(/[^a-zA-Z0-9_-]/g, "-"),
    title: record.title.trim().slice(0, 120),
    category: pickCategory(record.title),
    description: uploader ? `${uploader} tarafından paylaşılan sahne.` : "Topluluk tarafından paylaşılan sahne.",
    videoUrl: record.videoUrl,
    coverUrl: record.coverUrl,
    duration,
    difficulty: pickDifficulty(duration),
    lines: [],
    segmentCount: null,
    speakerCount: null,
    origin: "ornek",
    credit: `${record.credit} · ${record.sourceUrl}`,
  };
}

let cached: Clip[] | null = null;

export function getDublasanaClips(): Clip[] {
  if (cached) return cached;
  const seen = new Set<string>();
  cached = (rawData.records as RawRecord[]).flatMap((record) => {
    const clip = toClip(record);
    if (!clip || seen.has(clip.id)) return [];
    seen.add(clip.id);
    return [clip];
  });
  return cached;
}

export function getDublasanaClip(id: string): Clip | undefined {
  return getDublasanaClips().find((clip) => clip.id === id);
}
