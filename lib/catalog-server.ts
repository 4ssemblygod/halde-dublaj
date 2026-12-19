import type { Clip, DubLine } from "@/lib/types";

interface CatalogRow {
  id: string;
  title: string;
  category: Clip["category"];
  description: string;
  video_url: string;
  background_url: string | null;
  cover_url: string;
  duration: number;
  difficulty: Clip["difficulty"];
  lines: DubLine[];
  origin: "ornek" | "kullanici";
  credit: string | null;
  segment_count: number | null;
  speaker_count: number | null;
  analyzed_at: string | null;
}

type CatalogImportRow = Omit<CatalogRow, "segment_count" | "speaker_count" | "analyzed_at">;

function credentials() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase sunucu yapılandırması eksik.");
  return { url: url.replace(/\/$/, ""), key };
}

export function isAllowedMediaUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    const configured = process.env.ALLOWED_HOSTS?.split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);
    const allowed = configured?.length ? configured : ["dublasana.com", "www.dublasana.com"];
    return url.protocol === "https:" && !url.port && !url.username && !url.password && allowed.includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export async function catalogRequest(path: string, init?: RequestInit) {
  const { url, key } = credentials();
  return fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
}

function toClip(row: CatalogRow): Clip {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    description: row.description,
    videoUrl: row.video_url,
    backgroundUrl: row.background_url ?? undefined,
    coverUrl: row.cover_url,
    duration: row.duration,
    difficulty: row.difficulty,
    lines: Array.isArray(row.lines) ? row.lines : [],
    origin: row.origin,
    credit: row.credit ?? undefined,
    segmentCount: row.segment_count,
    speakerCount: row.speaker_count,
  };
}

export async function getCatalogClips(): Promise<Clip[]> {
  try {
    const response = await catalogRequest("catalog_clips?select=id,title,category,description,video_url,background_url,cover_url,duration,difficulty,lines,origin,credit,segment_count,speaker_count&order=created_at.desc");
    if (!response.ok) return [];
    const rows = (await response.json()) as CatalogRow[];
    return Array.isArray(rows) ? rows.map(toClip) : [];
  } catch {
    return [];
  }
}

export function mapCatalogInput(input: unknown): CatalogImportRow | null {
  if (!input || typeof input !== "object") return null;
  const item = input as Record<string, unknown>;
  const categories = ["Komedi", "Film/Dizi", "Anime", "Viral", "Oyun"];
  const difficulties = ["Kolay", "Orta", "Zor"];
  const lines = item.lines;
  if (
    typeof item.id !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(item.id) ||
    typeof item.title !== "string" || item.title.trim().length < 1 || item.title.length > 120 ||
    typeof item.description !== "string" || item.description.length > 1000 ||
    !categories.includes(String(item.category)) || !difficulties.includes(String(item.difficulty)) ||
    typeof item.duration !== "number" || !Number.isFinite(item.duration) || item.duration <= 0 || item.duration > 7200 ||
    !isAllowedMediaUrl(item.videoUrl) || !isAllowedMediaUrl(item.coverUrl) ||
    (item.backgroundUrl != null && !isAllowedMediaUrl(item.backgroundUrl)) ||
    !Array.isArray(lines) || lines.length > 1000
  ) return null;

  const duration = item.duration as number;
  const validLines = lines.every((line) => {
    if (!line || typeof line !== "object") return false;
    const value = line as Record<string, unknown>;
    return typeof value.id === "string" && value.id.length <= 120 &&
      typeof value.start === "number" && Number.isFinite(value.start) && value.start >= 0 &&
      typeof value.end === "number" && Number.isFinite(value.end) && value.end > value.start && value.end <= duration &&
      typeof value.character === "string" && value.character.length <= 120 &&
      typeof value.text === "string" && value.text.length <= 2000;
  });
  if (!validLines) return null;

  return {
    id: item.id,
    title: item.title.trim(),
    category: item.category as Clip["category"],
    description: item.description.trim(),
    video_url: item.videoUrl,
    background_url: typeof item.backgroundUrl === "string" ? item.backgroundUrl : null,
    cover_url: item.coverUrl,
    duration,
    difficulty: item.difficulty as Clip["difficulty"],
    lines: lines as DubLine[],
    origin: "kullanici",
    credit: typeof item.credit === "string" ? item.credit.slice(0, 300) : null,
  };
}
