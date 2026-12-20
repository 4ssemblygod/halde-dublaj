import { SAMPLE_CLIPS, getSampleClip } from "@/lib/clips";
import { getDublasanaClip, getDublasanaClips } from "@/lib/dublasana-clips";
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
    analyzed: row.analyzed_at != null || row.segment_count != null,
  };
}

export async function getCatalogClips(): Promise<Clip[]> {
  try {
    const response = await catalogRequest("catalog_clips?select=id,title,category,description,video_url,background_url,cover_url,duration,difficulty,lines,origin,credit,segment_count,speaker_count,analyzed_at&order=created_at.desc");
    if (!response.ok) return [];
    const rows = (await response.json()) as CatalogRow[];
    return Array.isArray(rows) ? rows.map(toClip) : [];
  } catch {
    return [];
  }
}

export async function getAllClips(): Promise<Clip[]> {
  const catalog = await getCatalogClips();
  const analyzed = new Map(catalog.map((clip) => [clip.id, clip]));
  const base = [...SAMPLE_CLIPS, ...getDublasanaClips()].map((clip) => analyzed.get(clip.id) ?? clip);
  const baseIds = new Set(base.map((clip) => clip.id));
  return [...catalog.filter((clip) => !baseIds.has(clip.id)), ...base];
}

export async function getClipById(id: string): Promise<Clip | null> {
  const sample = getSampleClip(id);
  if (sample) return sample;
  try {
    const response = await catalogRequest(
      `catalog_clips?id=eq.${encodeURIComponent(id)}&select=id,title,category,description,video_url,background_url,cover_url,duration,difficulty,lines,origin,credit,segment_count,speaker_count,analyzed_at`,
    );
    if (response.ok) {
      const rows = (await response.json()) as CatalogRow[];
      if (Array.isArray(rows) && rows[0]) return toClip(rows[0]);
    }
  } catch {}
  return getDublasanaClip(id) ?? null;
}

/** Stores the analysis once so every later visit and every room reuses it instead of paying for a new transcription. */
export async function saveAnalysis(clipId: string, lines: DubLine[], speakerCount: number) {
  const analysis = { lines, segment_count: lines.length, speaker_count: speakerCount, analyzed_at: new Date().toISOString() };
  const source = getDublasanaClip(clipId);
  const response = source
    ? await catalogRequest("catalog_clips?on_conflict=id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          id: source.id,
          title: source.title,
          category: source.category,
          description: source.description,
          video_url: source.videoUrl,
          cover_url: source.coverUrl,
          duration: source.duration,
          difficulty: source.difficulty,
          origin: "ornek",
          credit: source.credit ?? null,
          ...analysis,
        }),
      })
    : await catalogRequest(`catalog_clips?id=eq.${encodeURIComponent(clipId)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(analysis),
      });
  if (!response.ok) console.error("[catalog] analysis could not be saved", response.status);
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
