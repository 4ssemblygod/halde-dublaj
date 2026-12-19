export const CATEGORIES = ["Komedi", "Film/Dizi", "Anime", "Viral", "Oyun"] as const;

export type Category = (typeof CATEGORIES)[number];

export type Difficulty = "Kolay" | "Orta" | "Zor";

export interface DubLine {
  id: string;
  start: number;
  end: number;
  character: string;
  text: string;
  /** Diarized speaker label, e.g. "Konuşmacı 1". Falls back to `character` when absent. */
  speaker?: string;
}

export interface DiarizedSegment {
  speaker: string;
  start: number;
  end: number;
  text: string;
  /** 1-based position of this segment within its speaker's lines. */
  index: number;
  /** Total number of lines spoken by this speaker. */
  total: number;
}

export interface DiarizeResult {
  provider: "deepgram" | "yerel";
  speakers: { label: string; count: number }[];
  segments: DiarizedSegment[];
}

export interface Clip {
  id: string;
  title: string;
  category: Category;
  description: string;
  videoUrl: string;
  /** Music + effects stem with the original voices removed. */
  backgroundUrl?: string;
  coverUrl: string;
  duration: number;
  difficulty: Difficulty;
  lines: DubLine[];
  origin: "ornek" | "kullanici" | "katalog";
  credit?: string;
  /** Original catalog page the clip was imported from. */
  sourceUrl?: string;
}

export interface DubResult {
  id: string;
  clipId: string;
  clipTitle: string;
  coverUrl: string;
  url: string;
  mimeType: string;
  extension: string;
  createdAt: number;
}
