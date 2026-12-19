"use client";

export interface DubTake {
  blob: Blob;
  offset: number;
}

export interface MergeOptions {
  videoUrl: string;
  takes: DubTake[];
  originalVolume?: number;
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
 * Renders the clip in real time onto a canvas while mixing the ducked original
 * soundtrack with each recorded take at its timeline offset, and records the
 * combined stream. Runs entirely in the browser; an ffmpeg.wasm or server-side
 * merger can replace this function behind the same signature.
 */
export async function mergeDub({
  videoUrl,
  takes,
  originalVolume = 0.12,
  watermark,
  onProgress,
  audioContext,
}: MergeOptions): Promise<MergeOutput> {
  const mimeType = pickVideoMime();
  if (!mimeType) throw new Error("Bu tarayıcı video kaydını desteklemiyor.");

  const ctx = audioContext ?? new AudioContext();
  await ctx.resume();

  const video = document.createElement("video");
  video.src = videoUrl;
  video.crossOrigin = "anonymous";
  video.playsInline = true;
  video.preload = "auto";
  const ready = once(video, "loadeddata");
  video.load();
  await ready;

  const buffers = await Promise.all(
    takes.map(async (take) => ({
      offset: take.offset,
      buffer: await ctx.decodeAudioData(await take.blob.arrayBuffer()),
    })),
  );

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth || 1280;
  canvas.height = video.videoHeight || 720;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Canvas başlatılamadı.");

  const destination = ctx.createMediaStreamDestination();
  const source = ctx.createMediaElementSource(video);
  const originalGain = ctx.createGain();
  originalGain.gain.value = originalVolume;
  source.connect(originalGain).connect(destination);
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
  for (const { buffer, offset } of buffers) {
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(voiceGain);
    node.start(Math.max(ctx.currentTime, startAt + offset));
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
  if (!audioContext) await ctx.close();

  const baseType = mimeType.split(";")[0];
  return {
    blob: new Blob(chunks, { type: baseType }),
    mimeType: baseType,
    extension: baseType.includes("mp4") ? "mp4" : "webm",
  };
}
