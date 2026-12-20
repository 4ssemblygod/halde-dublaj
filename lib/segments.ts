import type { DubLine } from "@/lib/types";

export interface DiarizedSegment {
  start: number;
  end: number;
  speaker: number | null;
  text: string;
}

/**
 * Keeps the named characters from the rough source captions: whichever old line overlaps a new
 * segment the most votes for that speaker's name, so "Cihat" does not turn into "Kişi 1".
 */
export function inheritCharacterNames(lines: DubLine[], previous: DubLine[]): DubLine[] {
  if (lines.length === 0 || previous.length === 0) return lines;
  const votes = new Map<string, Map<string, number>>();
  for (const line of lines) {
    const middle = (line.start + line.end) / 2;
    let best: DubLine | null = null;
    let bestOverlap = 0;
    for (const old of previous) {
      const overlap = Math.min(line.end, old.end) - Math.max(line.start, old.start);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        best = old;
      }
    }
    if (!best) {
      let bestDistance = 2.5;
      for (const old of previous) {
        const distance = Math.abs((old.start + old.end) / 2 - middle);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = old;
        }
      }
    }
    if (!best) continue;
    const bucket = votes.get(line.character) ?? new Map<string, number>();
    bucket.set(best.character, (bucket.get(best.character) ?? 0) + 1);
    votes.set(line.character, bucket);
  }
  const speakers = [...votes.entries()].sort(
    (a, b) => [...b[1].values()].reduce((sum, n) => sum + n, 0) - [...a[1].values()].reduce((sum, n) => sum + n, 0),
  );
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const [speaker, bucket] of speakers) {
    const ranked = [...bucket.entries()].sort((a, b) => b[1] - a[1]);
    const pick = ranked.find(([name]) => !used.has(name)) ?? ranked[0];
    if (!pick) continue;
    names.set(speaker, pick[0]);
    used.add(pick[0]);
  }
  return lines.map((line) => {
    const name = names.get(line.character);
    return name && name !== line.character ? { ...line, character: name } : line;
  });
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
