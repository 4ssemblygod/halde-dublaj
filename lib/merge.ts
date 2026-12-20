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
  /** Text burned into the bottom-right corner of the output video. */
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

const MIX_SAMPLE_RATE = 48000;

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

interface SpeechWindow {
  start: number;
  end: number;
}

const SPEECH_PAD_START = 0.06;
const SPEECH_PAD_END = 0.12;
const GATE_RAMP = 0.02;

const STEM_MIN_QUALITY = 0.35;
const STEM_MAX_GAIN = 1.6;
const MIN_GAP_SECONDS = 0.3;
const MAX_BED_SEGMENT_SECONDS = 3;
const MAX_BED_TOTAL_SECONDS = 12;
const BED_FADE_SECONDS = 0.035;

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

/** Schedules a gain gate whose events are clip-relative [seconds, gain] pairs, with short ramps to avoid clicks. */
function scheduleGate(
  param: AudioParam,
  events: Array<[number, number]>,
  { base = 0, floor = 0 }: { base?: number; floor?: number } = {},
) {
  let previous = 0;
  let lastTime = floor;
  param.setValueAtTime(0, floor);
  for (const [offset, value] of events) {
    if (value === previous) continue;
    const target = Math.max(floor, base + offset);
    const rampStart = Math.max(lastTime, target - GATE_RAMP);
    param.setValueAtTime(previous, rampStart);
    const rampEnd = Math.max(target, rampStart + 0.001);
    param.linearRampToValueAtTime(value, rampEnd);
    lastTime = rampEnd;
    previous = value;
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Dialogue-free stretches of the clip: the only parts where the original mix is guaranteed voice-free. */
function gapSegments(windows: SpeechWindow[], duration: number): SpeechWindow[] {
  const gaps: SpeechWindow[] = [];
  let cursor = 0;
  for (const window of windows) {
    if (window.start - cursor >= MIN_GAP_SECONDS) gaps.push({ start: cursor, end: window.start });
    cursor = Math.max(cursor, window.end);
  }
  const tail = Number.isFinite(duration) && duration > 0 ? duration - 0.04 : Number.POSITIVE_INFINITY;
  if (tail - cursor >= MIN_GAP_SECONDS) gaps.push({ start: cursor, end: tail });
  return gaps;
}

/**
 * Compares a separated background stem with the original mix over the dialogue-free gaps.
 * A low correlation means the stem is missing the scene's real ambience (or is mis-scaled), so it is dropped.
 */
function matchStem(original: AudioBuffer, stem: AudioBuffer, gaps: SpeechWindow[], duration: number) {
  const rate = original.sampleRate;
  const ratio = stem.sampleRate / rate;
  const regions = gaps.length > 0 ? gaps : [{ start: 0, end: Math.min(duration, original.duration) }];
  const left = original.getChannelData(0);
  const right = original.numberOfChannels > 1 ? original.getChannelData(1) : left;
  const stemChannels: Float32Array[] = [];
  for (let c = 0; c < stem.numberOfChannels; c++) stemChannels.push(stem.getChannelData(c));
  const stride = Math.max(1, Math.floor(rate / 12000));
  let dot = 0;
  let stemEnergy = 0;
  let originalEnergy = 0;
  for (const region of regions) {
    const from = Math.max(0, Math.floor(region.start * rate) + 200);
    const to = Math.min(left.length, Math.ceil(region.end * rate) - 200);
    for (let i = from; i < to; i += stride) {
      const index = Math.floor(i * ratio);
      if (index >= stemChannels[0].length) break;
      const o = (left[i] + right[i]) / 2;
      let s = 0;
      for (const channel of stemChannels) s += channel[index];
      s /= stemChannels.length;
      dot += o * s;
      stemEnergy += s * s;
      originalEnergy += o * o;
    }
  }
  if (stemEnergy <= 0 || originalEnergy <= 0) return { quality: 0, gain: 1 };
  return { quality: dot / Math.sqrt(stemEnergy * originalEnergy), gain: dot / stemEnergy };
}

/**
 * Builds a seamless-enough ambience loop out of the clip's own dialogue-free stretches, used under the
 * dialogue when the clip has no usable separated stem so birds, room tone and score do not drop out.
 */
async function buildAmbienceLoop(original: AudioBuffer, gaps: SpeechWindow[]): Promise<AudioBuffer | null> {
  const pieces: Array<{ start: number; length: number; at: number }> = [];
  let cursor = 0;
  for (const gap of gaps) {
    const usable = Math.min(gap.end, original.duration) - gap.start - 0.06;
    const length = Math.min(usable, MAX_BED_SEGMENT_SECONDS);
    if (length < MIN_GAP_SECONDS) continue;
    pieces.push({ start: gap.start + 0.03, length, at: cursor });
    cursor += length;
    if (cursor >= MAX_BED_TOTAL_SECONDS) break;
  }
  if (pieces.length === 0 || cursor < MIN_GAP_SECONDS) return null;
  const channels = Math.min(2, original.numberOfChannels);
  const loop = new OfflineAudioContext(channels, Math.max(1, Math.ceil(cursor * original.sampleRate)), original.sampleRate);
  for (const piece of pieces) {
    const node = loop.createBufferSource();
    node.buffer = original;
    const envelope = loop.createGain();
    const fade = Math.min(BED_FADE_SECONDS, piece.length / 3);
    envelope.gain.setValueAtTime(0, piece.at);
    envelope.gain.linearRampToValueAtTime(1, piece.at + fade);
    envelope.gain.setValueAtTime(1, Math.max(piece.at + fade, piece.at + piece.length - fade));
    envelope.gain.linearRampToValueAtTime(0, piece.at + piece.length);
    node.connect(envelope).connect(loop.destination);
    node.start(piece.at, piece.start, piece.length);
  }
  return loop.startRendering();
}

interface AmbiencePlan {
  ambienceBuffer: AudioBuffer | null;
  ambienceGain: number;
  ambienceLoop: boolean;
  /** Raw original mix: only audible in the gaps between dialogue lines. */
  rawEvents: Array<[number, number]>;
  /** Background stem or gap-built bed: only audible inside the dialogue windows. */
  ambienceEvents: Array<[number, number]>;
}

async function planAmbience(
  originalBuffer: AudioBuffer | null,
  backgroundBuffer: AudioBuffer | null,
  lines: MergeOptions["lines"],
  duration: number,
): Promise<AmbiencePlan> {
  const windows = buildSpeechWindows(lines, duration);
  const gaps = gapSegments(windows, duration);
  const rawEvents: Array<[number, number]> = [];
  const ambienceEvents: Array<[number, number]> = [];
  let cursor = 0;
  for (const window of windows) {
    if (window.start - cursor > 0.005) rawEvents.push([cursor, 1], [window.start, 0]);
    ambienceEvents.push([window.start, 1], [window.end, 0]);
    cursor = Math.max(cursor, window.end);
  }
  if (Number.isFinite(duration) && duration - cursor > 0.005) rawEvents.push([cursor, 1]);

  let ambienceBuffer: AudioBuffer | null = null;
  let ambienceGain = 1;
  let ambienceLoop = false;
  if (backgroundBuffer) {
    const match = originalBuffer ? matchStem(originalBuffer, backgroundBuffer, gaps, duration) : null;
    if (!match || match.quality >= STEM_MIN_QUALITY) {
      ambienceBuffer = backgroundBuffer;
      ambienceGain = match ? clamp(match.gain * 1.15, 0.9, STEM_MAX_GAIN) : 1;
    }
  }
  if (!ambienceBuffer && originalBuffer) {
    ambienceBuffer = await buildAmbienceLoop(originalBuffer, gaps);
    ambienceGain = 0.95;
    ambienceLoop = true;
  }
  return { ambienceBuffer, ambienceGain, ambienceLoop, rawEvents, ambienceEvents };
}

function drawWatermark(
  g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  watermark: string,
) {
  const fontSize = Math.round(height * 0.045);
  g.font = `700 ${fontSize}px sans-serif`;
  g.textAlign = "right";
  g.textBaseline = "bottom";
  g.fillStyle = "rgba(0,0,0,0.45)";
  g.fillText(watermark, width - fontSize * 0.6 + 2, height - fontSize * 0.5 + 2);
  g.fillStyle = "rgba(255,255,255,0.9)";
  g.fillText(watermark, width - fontSize * 0.6, height - fontSize * 0.5);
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

async function loadVideoBlob(videoUrl: string, onProgress?: (ratio: number) => void) {
  if (isRemoteMediaUrl(videoUrl)) return fetchRemoteVideoBlob(videoUrl, onProgress);
  const response = await fetch(videoUrl);
  if (!response.ok) throw new Error("Video indirilemedi.");
  const blob = await response.blob();
  onProgress?.(1);
  return blob;
}

async function decodeBuffer(ctx: AudioContext, blob: Blob) {
  return ctx.decodeAudioData(await blob.arrayBuffer());
}

/**
 * Replaces the clip's audio without touching its video stream: the original
 * video packets are copied bit-for-bit into a fresh MP4 and only the audio is
 * rebuilt (dub takes on top of the background bed / gated original mix),
 * rendered offline and encoded with WebCodecs. Because nothing is captured in
 * real time, the resulting video never freezes when the tab is in the
 * background and plays everywhere the source clip played.
 */
async function remuxDub(
  videoBlob: Blob,
  { backgroundUrl, takes, lines, watermark, onProgress }: Omit<MergeOptions, "videoUrl" | "audioContext">,
  ctx: AudioContext,
): Promise<MergeOutput> {
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(videoBlob), formats: mb.ALL_FORMATS });
  const sourceVideo = await input.getPrimaryVideoTrack();
  if (!sourceVideo) throw new Error("Videoda görüntü izi bulunamadı.");
  const duration = await input.computeDuration([sourceVideo]);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Video süresi okunamadı.");
  onProgress?.(0.15);

  const decodedTakes = await Promise.all(
    takes.map(async (take) => {
      try {
        return { offset: take.offset, maxDuration: take.maxDuration, buffer: await decodeBuffer(ctx, take.blob) };
      } catch {
        return null;
      }
    }),
  );

  const [backgroundBuffer, originalBuffer] = await Promise.all([
    backgroundUrl
      ? fetch(backgroundUrl)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("Arka plan sesi indirilemedi."))))
          .then((data) => ctx.decodeAudioData(data))
          .catch(() => null)
      : Promise.resolve(null),
    decodeBuffer(ctx, videoBlob).catch(() => null),
  ]);
  const plan = await planAmbience(originalBuffer, backgroundBuffer, lines, duration);
  onProgress?.(0.25);

  const offline = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * MIX_SAMPLE_RATE)), MIX_SAMPLE_RATE);
  const destination = offline.destination;

  if (originalBuffer) {
    // The untouched original mix plays between dialogue lines: full-fidelity birds, room tone and score.
    const raw = offline.createBufferSource();
    raw.buffer = originalBuffer;
    const rawGate = offline.createGain();
    rawGate.gain.value = 0;
    raw.connect(rawGate).connect(destination);
    scheduleGate(rawGate.gain, plan.rawEvents);
    raw.start(0);
  }
  if (plan.ambienceBuffer) {
    // Under the dialogue: the separated stem when it matches the scene, otherwise a bed built from
    // the clip's own dialogue-free stretches. The original voice is never part of this signal.
    const ambience = offline.createBufferSource();
    ambience.buffer = plan.ambienceBuffer;
    ambience.loop = plan.ambienceLoop;
    const ambienceGate = offline.createGain();
    ambienceGate.gain.value = 0;
    const ambienceLevel = offline.createGain();
    ambienceLevel.gain.value = plan.ambienceGain;
    ambience.connect(ambienceLevel).connect(ambienceGate).connect(destination);
    scheduleGate(ambienceGate.gain, plan.ambienceEvents);
    ambience.start(0);
  }

  for (const take of decodedTakes) {
    if (!take || take.offset >= duration) continue;
    let length = take.maxDuration != null ? Math.min(take.buffer.duration, take.maxDuration) : take.buffer.duration;
    length = Math.min(length, duration - take.offset);
    if (length <= 0.01) continue;
    const node = offline.createBufferSource();
    node.buffer = take.buffer;
    const takeGain = offline.createGain();
    takeGain.gain.setValueAtTime(1, take.offset);
    if (length < take.buffer.duration) {
      // Short fade so cutting the take at the line's end does not click.
      takeGain.gain.setValueAtTime(1, Math.max(take.offset, take.offset + length - 0.03));
      takeGain.gain.linearRampToValueAtTime(0, take.offset + length);
    }
    node.connect(takeGain).connect(destination);
    node.start(take.offset, 0, length);
  }

  const mixed = await offline.startRendering();
  onProgress?.(0.35);

  const audioCodec = (await mb.canEncodeAudio("aac"))
    ? "aac"
    : (await mb.canEncodeAudio("opus"))
      ? "opus"
      : null;
  if (!audioCodec) throw new Error("Bu tarayıcı ses kodlamayı desteklemiyor.");

  const format = new mb.Mp4OutputFormat();
  const output = new mb.Output({ format, target: new mb.BufferTarget() });

  // Burning the watermark requires re-encoding the picture; without one the source packets are copied untouched.
  let canvas: HTMLCanvasElement | null = null;
  let canvasContext: CanvasRenderingContext2D | null = null;
  let canvasSink: InstanceType<typeof mb.CanvasSink> | null = null;
  let videoSource: InstanceType<typeof mb.CanvasSource> | null = null;
  let conversion: Awaited<ReturnType<typeof mb.Conversion.init>> | null = null;

  if (watermark) {
    const width = sourceVideo.displayWidth;
    const height = sourceVideo.displayHeight;
    let videoCodec: import("mediabunny").VideoCodec | null = null;
    for (const codec of format.getSupportedVideoCodecs()) {
      if (await mb.canEncodeVideo(codec, { width, height })) {
        videoCodec = codec;
        break;
      }
    }
    if (!videoCodec) throw new Error("Bu tarayıcı videoyu yeniden kodlayamıyor.");
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvasContext = canvas.getContext("2d");
    if (!canvasContext) throw new Error("Canvas başlatılamadı.");
    videoSource = new mb.CanvasSource(canvas, {
      codec: videoCodec,
      quality: new mb.Quality("high"),
      keyFrameInterval: 2,
    });
    canvasSink = new mb.CanvasSink(sourceVideo);
    output.addVideoTrack(videoSource);
  } else {
    conversion = await mb.Conversion.init({
      input,
      output,
      composable: true,
      video: {},
      audio: { discard: true },
    });
    const videoDiscarded = conversion.discardedTracks.some((d) => d.track.type === "video" && d.reason !== "discarded_by_user");
    if (!conversion.isValid || videoDiscarded) throw new Error("Video akışı kopyalanamadı.");
  }

  const audioSource = new mb.AudioBufferSource({
    codec: audioCodec,
    quality: new mb.Quality({ bitrate: 128_000 }),
  });
  output.addAudioTrack(audioSource);
  await output.start();

  const tasks: Array<Promise<unknown>> = [
    (async () => {
      await audioSource.add(mixed);
      audioSource.close();
    })(),
  ];
  if (videoSource && canvasSink && canvas && canvasContext && watermark) {
    const targetCanvas = canvas;
    const g = canvasContext;
    const source = videoSource;
    const sink = canvasSink;
    const mark = watermark;
    tasks.push(
      (async () => {
        let firstTimestamp: number | null = null;
        for await (const frame of sink.canvases()) {
          if (firstTimestamp === null) firstTimestamp = frame.timestamp;
          const timestamp = Math.max(0, frame.timestamp - firstTimestamp);
          g.drawImage(frame.canvas, 0, 0, targetCanvas.width, targetCanvas.height);
          drawWatermark(g, targetCanvas.width, targetCanvas.height, mark);
          await source.add(timestamp, frame.duration);
          onProgress?.(0.35 + Math.min(1, timestamp / duration) * 0.65);
        }
        source.close();
      })(),
    );
  } else if (conversion) {
    conversion.onProgress = (progress) => onProgress?.(0.35 + progress * 0.65);
    tasks.push(conversion.execute());
  }

  try {
    await Promise.all(tasks);
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }

  const buffer = output.target.buffer;
  if (!buffer) throw new Error("Birleştirme çıktısı boş.");
  onProgress?.(1);
  return { blob: new Blob([buffer], { type: "video/mp4" }), mimeType: "video/mp4", extension: "mp4" };
}

/**
 * Fallback used only when the remuxer is unavailable: plays the clip in real
 * time onto a canvas and records canvas + WebAudio with MediaRecorder.
 */
async function recordDub(
  videoBlob: Blob,
  { backgroundUrl, takes, lines, watermark, onProgress }: Omit<MergeOptions, "videoUrl" | "audioContext">,
  ctx: AudioContext,
): Promise<MergeOutput> {
  const mimeType = pickVideoMime();
  if (!mimeType) throw new Error("Bu tarayıcı video kaydını desteklemiyor.");

  const objectUrl = URL.createObjectURL(videoBlob);
  const video = document.createElement("video");
  video.src = objectUrl;
  video.playsInline = true;
  video.muted = true;
  video.preload = "auto";
  // Keep the element in the document: some browsers stop decoding frames for detached videos.
  video.setAttribute("aria-hidden", "true");
  video.style.cssText = "position:fixed;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.appendChild(video);
  const ready = once(video, "loadeddata");
  video.load();

  try {
    await ready;

    const buffers = await Promise.all(
      takes.map(async (take) => ({
        offset: take.offset,
        maxDuration: take.maxDuration,
        buffer: await decodeBuffer(ctx, take.blob),
      })),
    );
    const [backgroundBuffer, originalBuffer] = await Promise.all([
      backgroundUrl
        ? fetch(backgroundUrl)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("Arka plan sesi indirilemedi."))))
            .then((data) => ctx.decodeAudioData(data))
            .catch(() => null)
        : Promise.resolve(null),
      decodeBuffer(ctx, videoBlob).catch(() => null),
    ]);
    const plan = await planAmbience(originalBuffer, backgroundBuffer, lines, video.duration);

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Canvas başlatılamadı.");

    const destination = ctx.createMediaStreamDestination();
    const source = ctx.createMediaElementSource(video);
    const rawGain = ctx.createGain();
    rawGain.gain.value = 0;
    rawGain.connect(destination);
    source.connect(rawGain);
    const ambienceGate = ctx.createGain();
    ambienceGate.gain.value = 0;
    const ambienceLevel = ctx.createGain();
    ambienceLevel.gain.value = plan.ambienceGain;
    ambienceLevel.connect(ambienceGate).connect(destination);
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 1;
    voiceGain.connect(destination);

    const drawFrame = () => {
      g.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (watermark) drawWatermark(g, canvas.width, canvas.height, watermark);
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

    const loop = () => {
      try {
        drawFrame();
      } catch {}
      onProgress?.(Math.min(1, video.currentTime / (video.duration || 1)));
      rafId = requestAnimationFrame(loop);
    };
    let rafId = 0;

    const sources: AudioBufferSourceNode[] = [];
    recorder.start(250);
    await video.play();
    const now = ctx.currentTime;
    const startAt = now - video.currentTime;
    scheduleGate(rawGain.gain, plan.rawEvents, { base: startAt, floor: now });
    scheduleGate(ambienceGate.gain, plan.ambienceEvents, { base: startAt, floor: now });
    if (plan.ambienceBuffer) {
      const bed = ctx.createBufferSource();
      bed.buffer = plan.ambienceBuffer;
      bed.loop = plan.ambienceLoop;
      bed.connect(ambienceLevel);
      const offset = video.currentTime % plan.ambienceBuffer.duration;
      bed.start(now, offset);
      sources.push(bed);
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
    try {
      drawFrame();
    } catch {}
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

    const baseType = mimeType.split(";")[0];
    return {
      blob: new Blob(chunks, { type: baseType }),
      mimeType: baseType,
      extension: baseType.includes("mp4") ? "mp4" : "webm",
    };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function mergeDub(options: MergeOptions): Promise<MergeOutput> {
  const ctx = options.audioContext ?? new AudioContext();
  try {
    await ctx.resume().catch(() => {});
    const videoBlob = await loadVideoBlob(options.videoUrl, (ratio) => options.onProgress?.(ratio * 0.12));
    try {
      return await remuxDub(videoBlob, options, ctx);
    } catch {
      return await recordDub(videoBlob, options, ctx);
    }
  } finally {
    if (!options.audioContext) await ctx.close().catch(() => {});
  }
}
