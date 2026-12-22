import { getClipById, isAllowedMediaUrl, saveAnalysis } from "@/lib/catalog-server";
import { getDublasanaClip, getDublasanaClips } from "@/lib/dublasana-clips";
import { inheritCharacterNames, segmentsToLines } from "@/lib/segments";
import { clipCast } from "@/lib/utils";

export const maxDuration = 60;

interface DeepgramWord {
  start?: number;
  end?: number;
  speaker?: number;
  punctuated_word?: string;
  word?: string;
}

interface DeepgramResponse {
  results?: {
    utterances?: Array<{ start?: number; end?: number; speaker?: number; transcript?: string }>;
    channels?: Array<{ alternatives?: Array<{ words?: DeepgramWord[] }> }>;
  };
}

interface Segment {
  start: number;
  end: number;
  speaker: number | null;
  text: string;
}

const MIN_SENTENCE_SPLIT_SECONDS = 2.5;
const MAX_WORD_GAP_SECONDS = 0.7;

// A new line starts on a speaker change, a long pause, or a sentence end once the line is long enough.
// Finer lines let the user correct speakers the model merged together.
function splitWordsIntoSegments(words: DeepgramWord[]): Segment[] {
  const segments: Segment[] = [];
  let current: Segment | null = null;
  let previousToken = "";
  for (const word of words) {
    const token = word.punctuated_word ?? word.word ?? "";
    if (!token) continue;
    const start = word.start ?? 0;
    const end = word.end ?? start;
    const speaker = word.speaker ?? null;
    const startsNew =
      current === null ||
      current.speaker !== speaker ||
      start - current.end > MAX_WORD_GAP_SECONDS ||
      (/[.?!…]$/.test(previousToken) && current.end - current.start >= MIN_SENTENCE_SPLIT_SECONDS);
    if (startsNew || current === null) {
      current = { start, end, speaker, text: token };
      segments.push(current);
    } else {
      current.end = end;
      current.text += ` ${token}`;
    }
    previousToken = token;
  }
  return segments;
}

// Behind a proxy (v0 preview, Vercel) request.url may carry an internal host,
// so compare the browser's Origin against the forwarded/public host instead.
function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") === "same-origin";
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const allowedHosts = [
    request.headers.get("x-forwarded-host"),
    request.headers.get("host"),
    new URL(request.url).host,
  ]
    .flatMap((value) => (value ? value.split(",") : []))
    .map((value) => value.trim());
  return allowedHosts.includes(originHost);
}

export async function POST(request: Request) {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "Diarizasyon şu anda yapılandırılmadı: DEEPGRAM_API_KEY eksik." }, { status: 503 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 10_000) return Response.json({ error: "İstek boyutu sınırı aşıldı." }, { status: 413 });

  let body: { url?: unknown; clipId?: unknown };
  try {
    const text = await request.text();
    if (text.length > 10_000) return Response.json({ error: "İstek boyutu sınırı aşıldı." }, { status: 413 });
    body = JSON.parse(text) as { url?: unknown; clipId?: unknown };
  } catch {
    return Response.json({ error: "Geçerli JSON bekleniyor." }, { status: 400 });
  }
  if (!isAllowedMediaUrl(body.url)) {
    return Response.json({ error: "Medya URL'si HTTPS ve izin verilen alan adlarından biri olmalı." }, { status: 400 });
  }
  // Known catalog clips are always analyzable; any other URL must come from this app's own origin.
  const isCatalogClip = getDublasanaClips().some((clip) => clip.videoUrl === body.url);
  if (!isCatalogClip && !isSameOriginRequest(request)) {
    return Response.json({ error: "Bu istek kaynağına izin verilmiyor." }, { status: 403 });
  }
  if (body.clipId !== undefined && (typeof body.clipId !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(body.clipId))) {
    return Response.json({ error: "Klip kimliği geçersiz." }, { status: 400 });
  }

  const known = typeof body.clipId === "string" ? await getClipById(body.clipId) : null;
  if (known && known.videoUrl !== body.url) {
    return Response.json({ error: "Klip ile medya adresi eşleşmiyor." }, { status: 400 });
  }
  // Dublasana clips ship their own script (line texts, timings and character names), so it is used as-is.
  const source = typeof body.clipId === "string" ? getDublasanaClip(body.clipId) : undefined;
  if (source && source.lines.length > 0) {
    return Response.json({
      lines: source.lines,
      segmentCount: source.lines.length,
      speakerCount: clipCast(source).length,
      cached: true,
    });
  }
  // Only a saved analysis counts as cached; captions without source text are transcribed once and then reused.
  if (known?.analyzed && known.lines.length > 0) {
    return Response.json({
      lines: known.lines,
      segmentCount: known.lines.length,
      speakerCount: new Set(known.lines.map((l) => l.character)).size,
      cached: true,
    });
  }

  const endpoint = new URL("https://api.deepgram.com/v1/listen");
  endpoint.searchParams.set("model", "nova-3");
  endpoint.searchParams.set("language", "tr");
  // The latest diarization model separates close voices noticeably better than the default v1.
  endpoint.searchParams.set("diarize_model", "latest");
  endpoint.searchParams.set("utterances", "true");
  endpoint.searchParams.set("punctuate", "true");

  let result: DeepgramResponse;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Token ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url: body.url }),
      signal: AbortSignal.timeout(50_000),
      cache: "no-store",
    });
    if (!response.ok) {
      return Response.json({ error: "Deepgram medya analizini tamamlayamadı." }, { status: 502 });
    }
    result = (await response.json()) as DeepgramResponse;
  } catch {
    return Response.json({ error: "Deepgram servisine şu anda ulaşılamıyor." }, { status: 502 });
  }

  const words = result.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
  let segments = splitWordsIntoSegments(words);
  if (segments.length === 0) {
    segments = (result.results?.utterances ?? []).map((utterance) => ({
      start: utterance.start ?? 0,
      end: utterance.end ?? 0,
      speaker: utterance.speaker ?? null,
      text: utterance.transcript ?? "",
    }));
  }

  const transcribed = segmentsToLines(segments, known?.duration ?? 0);
  const lines = known ? inheritCharacterNames(transcribed, known.lines) : transcribed;
  const speakerCount = new Set(lines.map((line) => line.character)).size;
  if (known && lines.length > 0) {
    try {
      await saveAnalysis(known.id, lines, speakerCount);
    } catch {
      console.error("[diarize] catalog unreachable; returning analysis without saving");
    }
  }

  return Response.json({ lines, segmentCount: lines.length, speakerCount, cached: false });
}
