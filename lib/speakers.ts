import type { DiarizeResult, DubLine } from "./types";
import { createId } from "./utils";

export const ALL_SPEAKERS = "__tum__";

export function speakerOf(line: DubLine) {
  return line.speaker?.trim() || line.character.trim() || "Karakter";
}

export interface SpeakerSummary {
  label: string;
  count: number;
}

/** Speakers in order of first appearance on the timeline. */
export function summarizeSpeakers(lines: DubLine[]): SpeakerSummary[] {
  const counts = new Map<string, number>();
  [...lines]
    .sort((a, b) => a.start - b.start)
    .forEach((line) => {
      const label = speakerOf(line);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    });
  return [...counts].map(([label, count]) => ({ label, count }));
}

/** Maps line id to its "n / total" position within its own speaker. */
export function speakerPositions(lines: DubLine[]) {
  const sorted = [...lines].sort((a, b) => a.start - b.start);
  const totals = new Map<string, number>();
  sorted.forEach((l) => totals.set(speakerOf(l), (totals.get(speakerOf(l)) ?? 0) + 1));
  const seen = new Map<string, number>();
  const positions: Record<string, { index: number; total: number }> = {};
  sorted.forEach((l) => {
    const label = speakerOf(l);
    const index = (seen.get(label) ?? 0) + 1;
    seen.set(label, index);
    positions[l.id] = { index, total: totals.get(label) ?? index };
  });
  return positions;
}

export function linesFromDiarization(result: DiarizeResult): DubLine[] {
  return result.segments.map((segment) => ({
    id: createId("r"),
    start: segment.start,
    end: segment.end,
    character: segment.speaker,
    speaker: segment.speaker,
    text: segment.text,
  }));
}
