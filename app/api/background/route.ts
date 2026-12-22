import { resolveBackgroundStems } from "@/lib/background-server";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

function unavailable(error: string, status: number) {
  return Response.json({ status: "unavailable", error }, { status, headers: NO_STORE });
}

function clientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    let clipId: unknown = null;
    let audio: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData().catch(() => null);
      clipId = form?.get("clipId");
      const file = form?.get("audio");
      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_AUDIO_BYTES) return unavailable("Ses dosyası çok büyük.", 413);
        if (!/^(audio|video)\//.test(file.type)) return unavailable("Geçersiz ses dosyası.", 400);
        audio = file;
      }
    } else {
      const body = (await request.json().catch(() => null)) as { clipId?: unknown } | null;
      clipId = body?.clipId;
    }

    if (typeof clipId !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(clipId)) {
      return unavailable("Geçersiz klip.", 400);
    }

    const result = await resolveBackgroundStems(clipId, audio, clientKey(request));
    if (result.status === "unavailable") {
      return unavailable(result.error, result.error === "Klip bulunamadı." ? 404 : 502);
    }
    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    console.error("[background] istek işlenemedi", error);
    return unavailable("Arka plan sesi hazırlanamadı.", 500);
  }
}
