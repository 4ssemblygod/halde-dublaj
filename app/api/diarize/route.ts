import { catalogRequest, isAllowedMediaUrl } from "@/lib/catalog-server";

export const runtime = "nodejs";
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

export async function POST(request: Request) {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "Diarizasyon şu anda yapılandırılmadı: DEEPGRAM_API_KEY eksik." }, { status: 503 });
  }

  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: "Bu istek kaynağına izin verilmiyor." }, { status: 403 });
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
  if (body.clipId !== undefined && (typeof body.clipId !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(body.clipId))) {
    return Response.json({ error: "Klip kimliği geçersiz." }, { status: 400 });
  }

  const endpoint = new URL("https://api.deepgram.com/v1/listen");
  endpoint.searchParams.set("model", "nova-3");
  endpoint.searchParams.set("language", "tr");
  endpoint.searchParams.set("diarize", "true");
  endpoint.searchParams.set("utterances", "true");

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

  const utterances = result.results?.utterances ?? [];
  let segments = utterances.map((utterance) => ({
    start: utterance.start ?? 0,
    end: utterance.end ?? 0,
    speaker: utterance.speaker ?? null,
    text: utterance.transcript ?? "",
  }));
  if (segments.length === 0) {
    const words = result.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
    segments = words.map((word) => ({
      start: word.start ?? 0,
      end: word.end ?? 0,
      speaker: word.speaker ?? null,
      text: word.punctuated_word ?? word.word ?? "",
    }));
  }

  const segmentCount = segments.length;
  const speakerCount = new Set(segments.map((segment) => segment.speaker).filter((speaker) => speaker !== null)).size;
  if (typeof body.clipId === "string") {
    try {
      const saved = await catalogRequest(`catalog_clips?id=eq.${encodeURIComponent(body.clipId)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ segment_count: segmentCount, speaker_count: speakerCount, analyzed_at: new Date().toISOString() }),
      });
      if (!saved.ok) return Response.json({ error: "Analiz tamamlandı ancak katalog kaydı güncellenemedi." }, { status: 502 });
      const updatedRows = (await saved.json()) as unknown[];
      if (updatedRows.length === 0) return Response.json({ error: "Katalog klibi bulunamadı." }, { status: 404 });
    } catch {
      return Response.json({ error: "Analiz tamamlandı ancak katalog veritabanına ulaşılamadı." }, { status: 503 });
    }
  }

  return Response.json({ segments, segmentCount, speakerCount });
}
