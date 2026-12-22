"use client";

import { audioFileName } from "@/lib/audio-export";

const POLL_INTERVAL_MS = 1500;
const SLOW_POLL_INTERVAL_MS = 2500;
const MAX_WAIT_MS = 150_000;

interface BackgroundResponse {
  status?: "ready" | "pending" | "unavailable";
  stems?: string[];
  error?: string;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Asks the server for the clip's separated background (music + effects, voices removed).
 * The first call ships the extracted audio so fal can run Demucs; later calls poll the job.
 * Returns signed stem URLs, or null when separation is not possible (the merge then uses the local bed).
 */
export async function ensureBackgroundStems(
  clipId: string,
  audio: Blob | null,
  onStage?: (stage: string) => void,
): Promise<string[] | null> {
  const startedAt = Date.now();
  let attempt = 0;
  onStage?.("Arka plan sesi ayrıştırılıyor…");

  while (Date.now() - startedAt < MAX_WAIT_MS) {
    let response: Response;
    try {
      if (attempt === 0 && audio && audio.size > 0) {
        const form = new FormData();
        form.set("clipId", clipId);
        form.set("audio", audio, audioFileName(audio));
        response = await fetch("/api/background", { method: "POST", body: form });
      } else {
        response = await fetch("/api/background", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clipId }),
        });
      }
    } catch (error) {
      console.warn("[background] istek gönderilemedi", error);
      return null;
    }

    const result = (await response.json().catch(() => null)) as BackgroundResponse | null;
    if (response.ok && result?.status === "ready" && result.stems && result.stems.length > 0) return result.stems;
    if (!response.ok || result?.status === "unavailable") {
      console.warn("[background] arka plan hazırlanamadı:", result?.error ?? response.status);
      return null;
    }

    attempt += 1;
    if (attempt === 4) onStage?.("Arka plan sesi hâlâ hazırlanıyor…");
    await wait(attempt < 4 ? POLL_INTERVAL_MS : SLOW_POLL_INTERVAL_MS);
  }
  return null;
}
