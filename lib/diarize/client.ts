"use client";

import type { DiarizeResult } from "../types";
import { diarizeLocally } from "./local";
import { encodeWav } from "./wav";

const UPLOAD_LIMIT = 4 * 1024 * 1024 - 1024;

async function toMono(source: Blob | string, sampleRate: number) {
  const data =
    typeof source === "string"
      ? await fetch(source).then((r) => {
          if (!r.ok) throw new Error("Klibin sesi indirilemedi.");
          return r.arrayBuffer();
        })
      : await source.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(data);
    const frames = Math.max(1, Math.ceil(decoded.duration * sampleRate));
    const offline = new OfflineAudioContext(1, frames, sampleRate);
    const node = offline.createBufferSource();
    node.buffer = decoded;
    node.connect(offline.destination);
    node.start();
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } catch {
    throw new Error("Klibin ses kanalı okunamadı.");
  } finally {
    ctx.close().catch(() => {});
  }
}

/**
 * Extracts the clip's audio, sends it to /api/diarize, and returns speaker-separated
 * segments. Falls back to in-browser analysis when the audio is too long to upload
 * or the endpoint is unreachable.
 */
export async function analyzeSpeech(source: Blob | string): Promise<DiarizeResult> {
  let rate = 16000;
  let samples = await toMono(source, rate);
  if (samples.length * 2 + 44 > UPLOAD_LIMIT) {
    rate = 8000;
    samples = await toMono(source, rate);
  }
  if (samples.length * 2 + 44 > UPLOAD_LIMIT) return diarizeLocally(samples, rate);

  try {
    const res = await fetch("/api/diarize", {
      method: "POST",
      headers: { "Content-Type": "audio/wav" },
      body: encodeWav(samples, rate),
    });
    if (!res.ok) throw new Error(`diarize ${res.status}`);
    return (await res.json()) as DiarizeResult;
  } catch {
    return diarizeLocally(samples, rate);
  }
}
