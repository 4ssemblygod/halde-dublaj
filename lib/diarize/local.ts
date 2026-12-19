import type { DiarizeResult, DiarizedSegment } from "../types";

// Dependency-free fallback used when no STT/diarization provider is configured.
// It finds speech regions from short-term energy, then groups them into speakers
// by their median pitch. It produces timings only; text is left for the user.

const FRAME_SEC = 0.02;
const MIN_SEGMENT = 0.35;
const MAX_GAP = 0.32;
const MAX_SEGMENT = 7;
const PITCH_GAP = Math.log(1.17);
const MAX_SPEAKERS = 4;

const round2 = (n: number) => Math.round(n * 100) / 100;

function frameEnergies(samples: Float32Array, sampleRate: number) {
  const size = Math.max(1, Math.round(FRAME_SEC * sampleRate));
  const count = Math.floor(samples.length / size);
  const db = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let sum = 0;
    for (let i = f * size; i < (f + 1) * size; i++) sum += samples[i] * samples[i];
    db[f] = 10 * Math.log10(sum / size + 1e-10);
  }
  return { db, size };
}

function percentile(values: ArrayLike<number>, p: number) {
  const sorted = Array.from(values).sort((a, b) => a - b);
  if (sorted.length === 0) return -100;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

function detectRegions(db: Float32Array) {
  const floor = percentile(db, 0.15);
  const peak = percentile(db, 0.95);
  const threshold = Math.max(floor + Math.max(6, (peak - floor) * 0.35), -55);
  const regions: [number, number][] = [];
  let start = -1;
  for (let f = 0; f <= db.length; f++) {
    const active = f < db.length && db[f] > threshold;
    if (active && start < 0) start = f;
    if (!active && start >= 0) {
      regions.push([start, f]);
      start = -1;
    }
  }
  const gapFrames = Math.round(MAX_GAP / FRAME_SEC);
  const merged: [number, number][] = [];
  for (const r of regions) {
    const last = merged.at(-1);
    if (last && r[0] - last[1] <= gapFrames) last[1] = r[1];
    else merged.push([...r]);
  }
  const minFrames = Math.round(MIN_SEGMENT / FRAME_SEC);
  const maxFrames = Math.round(MAX_SEGMENT / FRAME_SEC);
  const result: [number, number][] = [];
  const split = (a: number, b: number) => {
    if (b - a <= maxFrames) {
      result.push([a, b]);
      return;
    }
    const lo = a + Math.floor((b - a) * 0.3);
    const hi = a + Math.floor((b - a) * 0.7);
    let cut = lo;
    for (let f = lo; f < hi; f++) if (db[f] < db[cut]) cut = f;
    split(a, cut);
    split(cut, b);
  };
  merged.filter(([a, b]) => b - a >= minFrames).forEach(([a, b]) => split(a, b));
  return { regions: result, threshold };
}

function framePitch(samples: Float32Array, offset: number, length: number, sampleRate: number) {
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.floor(sampleRate / 70);
  if (offset + length + maxLag > samples.length) return null;
  let energy = 0;
  for (let i = 0; i < length; i++) energy += samples[offset + i] ** 2;
  if (energy < 1e-4) return null;
  let bestLag = -1;
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let norm = 0;
    for (let i = 0; i < length; i++) {
      corr += samples[offset + i] * samples[offset + i + lag];
      norm += samples[offset + i + lag] ** 2;
    }
    const score = corr / Math.sqrt(energy * norm + 1e-10);
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  return best > 0.45 && bestLag > 0 ? sampleRate / bestLag : null;
}

function regionPitch(samples: Float32Array, sampleRate: number, startSec: number, endSec: number) {
  const win = Math.round(0.04 * sampleRate);
  const hop = Math.round(0.03 * sampleRate);
  const pitches: number[] = [];
  for (let s = Math.round(startSec * sampleRate); s + win < endSec * sampleRate; s += hop) {
    const p = framePitch(samples, s, win, sampleRate);
    if (p) pitches.push(p);
  }
  return pitches.length >= 3 ? percentile(pitches, 0.5) : null;
}

/** Groups segments into speakers by gaps in log-pitch, labelled by first appearance. */
function clusterSpeakers(pitches: (number | null)[]) {
  const known = pitches
    .map((p, i) => ({ i, v: p ? Math.log(p) : null }))
    .filter((x): x is { i: number; v: number } => x.v !== null)
    .sort((a, b) => a.v - b.v);
  const groupOf = new Array<number>(pitches.length).fill(0);
  if (known.length === 0) return groupOf;

  const gaps = known.slice(1).map((x, k) => ({ k: k + 1, gap: x.v - known[k].v }));
  const cuts = gaps
    .filter((g) => g.gap > PITCH_GAP)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, MAX_SPEAKERS - 1)
    .map((g) => g.k)
    .sort((a, b) => a - b);

  const centers: number[] = [];
  let group = 0;
  let from = 0;
  [...cuts, known.length].forEach((to) => {
    const slice = known.slice(from, to);
    slice.forEach((x) => (groupOf[x.i] = group));
    centers.push(slice.reduce((s, x) => s + x.v, 0) / slice.length);
    group++;
    from = to;
  });

  pitches.forEach((p, i) => {
    if (p) return;
    let prev = i - 1;
    while (prev >= 0 && !pitches[prev]) prev--;
    groupOf[i] = prev >= 0 ? groupOf[prev] : 0;
  });
  return groupOf;
}

export function finalizeSegments(raw: { speakerKey: string; start: number; end: number; text: string }[]): DiarizeResult["segments"] {
  const sorted = [...raw].sort((a, b) => a.start - b.start);
  const labels = new Map<string, string>();
  sorted.forEach((s) => {
    if (!labels.has(s.speakerKey)) labels.set(s.speakerKey, `Konuşmacı ${labels.size + 1}`);
  });
  const totals = new Map<string, number>();
  sorted.forEach((s) => totals.set(s.speakerKey, (totals.get(s.speakerKey) ?? 0) + 1));
  const seen = new Map<string, number>();
  return sorted.map<DiarizedSegment>((s) => {
    const index = (seen.get(s.speakerKey) ?? 0) + 1;
    seen.set(s.speakerKey, index);
    return {
      speaker: labels.get(s.speakerKey)!,
      start: round2(s.start),
      end: round2(s.end),
      text: s.text.trim().slice(0, 160),
      index,
      total: totals.get(s.speakerKey)!,
    };
  });
}

export function summarize(segments: DiarizedSegment[]): DiarizeResult["speakers"] {
  const counts = new Map<string, number>();
  segments.forEach((s) => counts.set(s.speaker, (counts.get(s.speaker) ?? 0) + 1));
  return [...counts].map(([label, count]) => ({ label, count }));
}

export function diarizeLocally(samples: Float32Array, sampleRate: number): DiarizeResult {
  const { db, size } = frameEnergies(samples, sampleRate);
  const { regions } = detectRegions(db);
  const frameSec = size / sampleRate;
  const timed = regions.map(([a, b]) => ({ start: a * frameSec, end: b * frameSec }));
  const pitches = timed.map((r) => regionPitch(samples, sampleRate, r.start, r.end));
  const groups = clusterSpeakers(pitches);
  const segments = finalizeSegments(
    timed.map((r, i) => ({ speakerKey: String(groups[i]), start: r.start, end: r.end, text: "" })),
  );
  return { provider: "yerel", speakers: summarize(segments), segments };
}
