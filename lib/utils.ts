import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Difficulty, DubLine } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatTime(seconds: number) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatTimePrecise(seconds: number) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const tenths = Math.floor((safe * 10) % 10);
  return `${formatTime(safe)}.${tenths}`;
}

export function estimateDifficulty(lines: DubLine[]): Difficulty {
  if (lines.length === 0) return "Kolay";
  const totalWords = lines.reduce((sum, l) => sum + l.text.trim().split(/\s+/).length, 0);
  const totalTime = lines.reduce((sum, l) => sum + Math.max(0.1, l.end - l.start), 0);
  const wordsPerSecond = totalWords / totalTime;
  if (wordsPerSecond > 2.6 || lines.length >= 6) return "Zor";
  if (wordsPerSecond > 1.9 || lines.length >= 4) return "Orta";
  return "Kolay";
}

export function createId(prefix = "id") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
