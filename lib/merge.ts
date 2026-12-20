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

/**
 * Fallback for clips without a separated background stem. Dialogue is usually
 * mixed to the center, so the side signal (L - R) keeps stereo ambience while
 * dropping centered voice, and the center is kept only below and above the
 * speech band. Mono/dual-mono clips have no side signal, so only that thin
 * center bed survives; it is played under dialogue instead of the raw mix.
 */
function connectVoiceRemover(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  const splitter = ctx.createChannelSplitter(2);
  input.connect(splitter);

  const invert = ctx.createGain();
  invert.gain.value = -1;
  const side = ctx.createGain();
  side.gain.value = 0.9;
  splitter.connect(side, 0);
  splitter.connect(invert, 1);
  invert.connect(side);

  const mid = ctx.createGain();
  mid.gain.value = 0.5;
  splitter.connect(mid, 0);
  splitter.connect(mid, 1);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 100;
  const lowOut = ctx.createGain();
  lowOut.gain.value = 0.6;
  const high = ctx.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 9000;
  const highOut = ctx.createGain();
  highOut.gain.value = 0.3;
  mid.connect(low).connect(lowOut);
  mid.connect(high).connect(highOut);

  const merger = ctx.createChannelMerger(2);
  const sideInverted = ctx.createGain();
  sideInverted.gain.value = -1;
  side.connect(merger, 0, 0);
  side.connect(sideInverted).connect(merger, 0, 1);
  lowOut.connect(merger, 0, 0);
  lowOut.connect(merger, 0, 1);
  highOut.connect(merger, 0, 0);
  highOut.connect(merger, 0, 1);
  merger.connect(output);
}

/**
 * Renders the clip in real time onto a canvas while replacing the original
 * dialogue: original voice is muted and each take plays at its timeline offset
 * on top of the background bed, which stays at its original level for the
 * whole clip and is never ducked under the dub. Runs entirely in the browser;
 * an ffmpeg.wasm or server-side merger can replace this function behind the
 * same signature.
 */
export async function mergeDub({
  videoUrl,
  backgroundUrl,
  takes,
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
  const processedGain = ctx.createGain();
  processedGain.gain.value = 0;
  processedGain.connect(destination);
  if (!backgroundBuffer) connectVoiceRemover(ctx, source, processedGain);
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
    // The raw mix never plays: its voice-reduced bed runs at full level for the whole clip so the
    // background keeps its level under the dub and original voice never leaks through.
    rawGain.gain.value = 0;
    processedGain.gain.setValueAtTime(1, now);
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
