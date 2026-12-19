import { diarizeLocally } from "@/lib/diarize/local";
import { configuredProvider, diarizeWithDeepgram } from "@/lib/diarize/providers";
import { decodeWav } from "@/lib/diarize/wav";

export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024;
const ACCEPTED = ["audio/wav", "audio/x-wav", "audio/wave"];

export async function GET() {
  return Response.json({ provider: configuredProvider() ?? "yerel", maxBytes: MAX_BYTES });
}

export async function POST(request: Request) {
  const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!ACCEPTED.includes(contentType)) {
    return Response.json({ error: "Ses verisi 16-bit PCM WAV olarak gönderilmeli." }, { status: 415 });
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) {
    return Response.json({ error: "Ses verisi çok büyük." }, { status: 413 });
  }
  const audio = await request.arrayBuffer();
  if (audio.byteLength === 0 || audio.byteLength > MAX_BYTES) {
    return Response.json({ error: "Ses verisi boş veya çok büyük." }, { status: 413 });
  }

  let decoded: ReturnType<typeof decodeWav>;
  try {
    decoded = decodeWav(audio);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "WAV okunamadı." }, { status: 400 });
  }

  if (configuredProvider() === "deepgram") {
    try {
      const result = await diarizeWithDeepgram(audio, "audio/wav");
      if (result.segments.length > 0) return Response.json(result);
    } catch (error) {
      console.error("[diarize] Deepgram isteği başarısız, yerel analize geçiliyor:", error);
    }
  }

  return Response.json(diarizeLocally(decoded.samples, decoded.sampleRate));
}
