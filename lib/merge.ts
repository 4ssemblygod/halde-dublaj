"use client";

import { fetchRemoteVideoBlob, isRemoteMediaUrl } from "./media";

export interface DubTake {
  blob: Blob;
  offset: number;
  /** Length of the dialogue line: anything the take plays past this is cut. */
  maxDuration?: number;
}

export interface MergeOptions {
  videoUrl: string;
  backgroundUrl?: string;
  takes: DubTake[];
  /** Dialogue timing of the clip, used to mute the original voice when there is no separated background stem. */
  lines?: Array<{ start: number; end: number }>;
  watermark?: string;
  onProgress?: (ratio: number) => void;
  audioContext?: AudioContext;
}

export interface MergeOutput {
  blob: Blob;
  mimeType: string;
  extension: "mp4" | "webm";
}

const VIDEO_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export function pickVideoMime() {
  if (typeof MediaRecorder === "undefined") return null;
  return VIDEO_MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export function pickAudioMime() {
  if (typeof MediaRecorder === "undefined") return undefined;
  return ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
}

function once(target: EventTarget, event: string) {
  return new Promise<void>((resolve, reject) => {
    const ok = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error(`Medya yüklenemedi (${event})`));
    };
    const cleanup = () => {
      target.removeEventListener(event, ok);
      target.removeEventListener("error", fail);
    };
    target.addEventListener(event, ok, { once: true });
    target.addEventListener("error", fail, { once: true });
  });
}

interface SpeechWindow {
  start: number;
  end: number;
}

const SPEECH_PAD_START = 0.06;
const SPEECH_PAD_END = 0.12;
const GATE_RAMP = 0.02;

/** Dialogue spans where the original mix must stay silent, padded slightly so word tails are covered. */
function buildSpeechWindows(lines: Array<{ start: number; end: number }> | undefined, duration: number): SpeechWindow[] {
  const limit = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  const padded = (lines ?? [])
    .map((line) => ({
      start: Math.max(0, line.start - SPEECH_PAD_START),
      end: Math.min(limit, line.end + SPEECH_PAD_END),
    }))
    .filter((window) => window.end > window.start)
    .sort((a, b) => a.start - b.start);
  const merged: SpeechWindow[] = [];
  for (const window of padded) {
    const last = merged[merged.length - 1];
    if (last && window.start <= last.end) last.end = Math.max(last.end, window.end);
    else merged.push({ ...window });
  }
  // No usable timing: keep the original mix silent for the whole clip rather than risk leaking its voice.
  return merged.length > 0 ? merged : [{ start: 0, end: limit }];
}

async function decodeOriginalAudio(ctx: AudioContext, source: string): Promise<AudioBuffer | null> {
  try {
    const response = await fetch(source);
    if (!response.ok) return null;
    return await ctx.decodeAudioData(await response.arrayBuffer());
  } catch {
    return null;
  }
}

/** Schedules a gain gate whose events are clip-relative [seconds, gain] pairs, with short ramps to avoid clicks. */
function applyGate(param: AudioParam, events: Array<[number, number]>, now: number, startAt: number) {
  let previous = 0;
  let lastTime = now;
  param.setValueAtTime(0, now);
  for (const [offset, value] of events) {
    if (value === previous) continue;
    const target = Math.max(now, startAt + offset);
    const rampStart = Math.max(lastTime, target - GATE_RAMP);
    param.setValueAtTime(previous, rampStart);
    const rampEnd = Math.max(target, rampStart + 0.001);
    param.linearRampToValueAtTime(value, rampEnd);
    lastTime = rampEnd;
    previous = value;
  }
}

/** True only when the track really carries a stereo ambience (L - R); mono and dual-mono tracks do not. */
function hasStereoContent(buffer: AudioBuffer) {
  if (buffer.numberOfChannels < 2) return false;
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const step = Math.max(1, Math.floor(left.length / 48000));
  let side = 0;
  let total = 0;
  for (let i = 0; i < left.length; i += step) {
    const difference = left[i] - right[i];
    side += difference * difference;
    total += left[i] * left[i] + right[i] * right[i];
  }
  return total > 0 && side / total > 0.02;
}

/**
 * Renders the clip in real time onto a canvas while replacing the original
 * dialogue: each take plays at its timeline offset on top of the background
 * bed. With a separated background stem the stem plays flat out for the whole
 * clip and the original mix never plays; without one, the original mix is only
 * heard between dialogue lines and is fully muted inside them. Runs entirely
 * in the browser; an ffmpeg.wasm or server-side merger can replace this
 * function behind the same signature.
 */
export async function mergeDub({
  videoUrl,
  backgroundUrl,
  takes,
  lines,
  watermark,
  onProgress,
  audioContext,
}: MergeOptions): Promise<MergeOutput> {
  const mimeType = pickVideoMime();
  if (!mimeType) throw new Error("Bu tarayıcı video kaydını desteklemiyor.");

  const ctx = audioContext ?? new AudioContext();
  await ctx.resume();

  // Remote clips are served without CORS headers, so copy them through the
  // same-origin proxy to get a canvas- and WebAudio-safe source.
  const remoteObjectUrl = isRemoteMediaUrl(videoUrl)
    ? URL.createObjectURL(await fetchRemoteVideoBlob(videoUrl))
    : null;
  const video = document.createElement("video");
  video.src = remoteObjectUrl ?? videoUrl;
  video.crossOrigin = "anonymous";
  video.playsInline = true;
  video.preload = "auto";
  const ready = once(video, "loadeddata");
  video.load();
  await ready;

  const buffers = await Promise.all(
    takes.map(async (take) => ({
      offset: take.offset,
      maxDuration: take.maxDuration,
      buffer: await ctx.decodeAudioData(await take.blob.arrayBuffer()),
    })),
  );
  const backgroundBuffer = backgroundUrl
    ? await fetch(backgroundUrl)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((data) => ctx.decodeAudioData(data))
        .catch(() => null)
    : null;

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth || 1280;
  canvas.height = video.videoHeight || 720;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Canvas başlatılamadı.");

  const destination = ctx.createMediaStreamDestination();
  const source = ctx.createMediaElementSource(video);
  // The element stays muted; it is only routed into the graph so it never plays aloud.
  const rawGain = ctx.createGain();
  rawGain.gain.value = 0;
  rawGain.connect(destination);
  source.connect(rawGain);
  const originalAudio = backgroundBuffer ? null : await decodeOriginalAudio(ctx, remoteObjectUrl ?? videoUrl);
  const sideBuffer = originalAudio && hasStereoContent(originalAudio) ? originalAudio : null;
  const sideGate = ctx.createGain();
  sideGate.gain.value = 0;
  sideGate.connect(destination);
  const backgroundGain = ctx.createGain();
  backgroundGain.gain.value = backgroundBuffer ? 1 : 0;
  backgroundGain.connect(destination);
  const voiceGain = ctx.createGain();
  voiceGain.gain.value = 1;
  voiceGain.connect(destination);

  const fontSize = Math.round(canvas.height * 0.045);
  const drawFrame = () => {
    g.drawImage(video, 0, 0, canvas.width, canvas.height);
    if (watermark) {
      g.font = `700 ${fontSize}px sans-serif`;
      g.textAlign = "right";
      g.textBaseline = "bottom";
      g.fillStyle = "rgba(0,0,0,0.45)";
      g.fillText(watermark, canvas.width - fontSize * 0.6 + 2, canvas.height - fontSize * 0.5 + 2);
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.fillText(watermark, canvas.width - fontSize * 0.6, canvas.height - fontSize * 0.5);
    }
  };
  drawFrame();

  const stream = new MediaStream([
    ...canvas.captureStream(30).getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 3_000_000,
    audioBitsPerSecond: 128_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  let rafId = 0;
  const loop = () => {
    drawFrame();
    onProgress?.(Math.min(1, video.currentTime / (video.duration || 1)));
    rafId = requestAnimationFrame(loop);
  };

  const sources: AudioBufferSourceNode[] = [];
  recorder.start(250);
  await video.play();
  const startAt = ctx.currentTime - video.currentTime;
  const now = ctx.currentTime;
  if (backgroundBuffer) {
    const bg = ctx.createBufferSource();
    bg.buffer = backgroundBuffer;
    bg.connect(backgroundGain);
    bg.start(now, video.currentTime);
    sources.push(bg);
    // The separated background stem plays flat out for the whole clip: no ducking under dialogue.
    backgroundGain.gain.setValueAtTime(1, now);
  } else {
    // No separated stem: the original mix only plays between dialogue lines and is fully muted
    // inside them, so the original voice can never leak under the dub. Stereo ambience (the side
    // signal) is kept under the lines only when the track genuinely carries one.
    const windows = buildSpeechWindows(lines, video.duration);
    const rawEvents: Array<[number, number]> = [];
    const sideEvents: Array<[number, number]> = [];
    let cursor = 0;
    for (const window of windows) {
      if (window.start - cursor > 0.005) rawEvents.push([cursor, 1], [window.start, 0]);
      sideEvents.push([window.start, 1], [window.end, 0]);
      cursor = Math.max(cursor, window.end);
    }
    const clipEnd = Number.isFinite(video.duration) ? video.duration : cursor;
    if (clipEnd - cursor > 0.005) rawEvents.push([cursor, 1]);
    applyGate(rawGain.gain, rawEvents, now, startAt);
    applyGate(sideGate.gain, sideEvents, now, startAt);
    if (sideBuffer) {
      const bed = ctx.createBufferSource();
      bed.buffer = sideBuffer;
      const splitter = ctx.createChannelSplitter(2);
      const side = ctx.createGain();
      side.gain.value = 0.9;
      const invert = ctx.createGain();
      invert.gain.value = -1;
      const negate = ctx.createGain();
      negate.gain.value = -1;
      const merger = ctx.createChannelMerger(2);
      bed.connect(splitter);
      splitter.connect(side, 0);
      splitter.connect(invert, 1);
      invert.connect(side);
      side.connect(merger, 0, 0);
      side.connect(negate).connect(merger, 0, 1);
      merger.connect(sideGate);
      bed.start(startAt, video.currentTime);
      sources.push(bed);
    }
  }
  for (const { buffer, offset, maxDuration } of buffers) {
    const planned = startAt + offset;
    const at = Math.max(ctx.currentTime, planned);
    let length = maxDuration != null ? Math.min(buffer.duration, maxDuration) : buffer.duration;
    if (at > planned) length -= at - planned;
    if (length <= 0.01) continue;
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    const takeGain = ctx.createGain();
    takeGain.gain.setValueAtTime(1, at);
    if (length < buffer.duration) {
      // Short fade so cutting the take at the line's end does not click.
      takeGain.gain.setValueAtTime(1, Math.max(at, at + length - 0.03));
      takeGain.gain.linearRampToValueAtTime(0, at + length);
    }
    node.connect(takeGain).connect(voiceGain);
    node.start(at, 0, length);
    sources.push(node);
  }
  loop();

  await once(video, "ended");
  cancelAnimationFrame(rafId);
  drawFrame();
  onProgress?.(1);
  await new Promise((r) => setTimeout(r, 150));
  recorder.stop();
  await stopped;

  sources.forEach((s) => {
    try {
      s.stop();
    } catch {}
  });
  stream.getTracks().forEach((t) => t.stop());
  source.disconnect();
  if (remoteObjectUrl) URL.revokeObjectURL(remoteObjectUrl);
  if (!audioContext) await ctx.close();

  const baseType = mimeType.split(";")[0];
  return {
    blob: new Blob(chunks, { type: baseType }),
    mimeType: baseType,
    extension: baseType.includes("mp4") ? "mp4" : "webm",
  };
}
