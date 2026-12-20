import type { DubLine } from "@/lib/types";

export interface DiarizedSegment {
  start: number;
  end: number;
  speaker: number | null;
  text: string;
}

export function segmentsToLines(segments: DiarizedSegment[], duration: number): DubLine[] {
  return segments
    .filter((s) => s.text.trim() && s.end - s.start >= 0.3)
    .map((s, i) => ({
      id: `seg-${i}`,
      start: s.start,
      end: Math.min(s.end, duration || s.end),
      character: s.speaker === null ? "Kişi 1" : `Kişi ${s.speaker + 1}`,
      text: s.text.trim(),
    }))
    .filter((line) => line.end > line.start);
}
