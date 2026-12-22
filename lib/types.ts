export const CATEGORIES = ["Komedi", "Film/Dizi", "Anime", "Viral", "Oyun"] as const;

export type Category = (typeof CATEGORIES)[number];

export type Difficulty = "Kolay" | "Orta" | "Zor";

export interface DubLine {
  id: string;
  start: number;
  end: number;
  character: string;
  text: string;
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
  /** Source site's full cast list, including characters whose lines were removed. */
  characters?: string[];
  segmentCount?: number | null;
  speakerCount?: number | null;
  /** True when the lines come from a saved server-side transcription instead of rough source captions. */
  analyzed?: boolean;
  origin: "ornek" | "kullanici";
  /** Original filename of a user-uploaded clip, used for client-side downloads. */
  fileName?: string;
  credit?: string;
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
