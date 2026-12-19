import type { DiarizeResult } from "../types";
import { finalizeSegments, summarize } from "./local";

interface DeepgramUtterance {
  start: number;
  end: number;
  speaker?: number;
  transcript: string;
}

/** Name of the configured STT + diarization provider, or null to use the local fallback. */
export function configuredProvider() {
  return process.env.DEEPGRAM_API_KEY ? ("deepgram" as const) : null;
}

export async function diarizeWithDeepgram(audio: ArrayBuffer, contentType: string): Promise<DiarizeResult> {
  const params = new URLSearchParams({
    model: process.env.DEEPGRAM_MODEL || "nova-2",
    language: process.env.DIARIZE_LANGUAGE || "tr",
    diarize: "true",
    utterances: "true",
    punctuate: "true",
    smart_format: "true",
  });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: "POST",
    headers: {
      Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`,
      "Content-Type": contentType,
    },
    body: audio,
    signal: AbortSignal.timeout(55_000),
  });
  if (!res.ok) throw new Error(`Deepgram ${res.status}`);
  const data = (await res.json()) as { results?: { utterances?: DeepgramUtterance[] } };
  const segments = finalizeSegments(
    (data.results?.utterances ?? [])
      .filter((u) => u.end - u.start >= 0.2)
      .map((u) => ({ speakerKey: String(u.speaker ?? 0), start: u.start, end: u.end, text: u.transcript })),
  );
  return { provider: "deepgram", speakers: summarize(segments), segments };
}
