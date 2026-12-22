import "server-only";
import { fal } from "@fal-ai/client";
import { getClipById } from "@/lib/catalog-server";
import { db } from "@/lib/rooms-server";

/** Private bucket holding one manifest + separated stems (music and effects, voices removed) per clip. */
export const BACKGROUND_BUCKET = "clip-backgrounds";

const DEMUCS_ENDPOINT = "fal-ai/demucs" as const;
const PENDING_TTL_MS = 10 * 60_000;
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const SUBMISSION_WINDOW_MS = 10 * 60_000;
const MAX_SUBMISSIONS_PER_WINDOW = 6;
const BUCKET_OPTIONS = {
  public: false,
  fileSizeLimit: 30 * 1024 * 1024,
  allowedMimeTypes: ["audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/ogg", "application/json"],
};

interface BackgroundManifest {
  status: "ready" | "pending";
  stems: string[];
  requestId?: string;
  submittedAt?: string;
  source?: "fal" | "precomputed";
  createdAt: string;
}

interface DemucsOutput {
  drums?: { url: string } | null;
  bass?: { url: string } | null;
  other?: { url: string } | null;
}

export type BackgroundResult =
  | { status: "ready"; stems: string[] }
  | { status: "pending" }
  | { status: "unavailable"; error: string };

const recentSubmissions = new Map<string, number[]>();

function allowSubmission(clientKey: string) {
  const now = Date.now();
  const recent = (recentSubmissions.get(clientKey) ?? []).filter((time) => now - time < SUBMISSION_WINDOW_MS);
  if (recent.length >= MAX_SUBMISSIONS_PER_WINDOW) {
    recentSubmissions.set(clientKey, recent);
    return false;
  }
  recent.push(now);
  recentSubmissions.set(clientKey, recent);
  return true;
}

function falClient() {
  const credentials = process.env.FAL_KEY;
  if (!credentials) throw new Error("FAL_KEY tanımlı değil.");
  fal.config({ credentials });
  return fal;
}

function describeFalFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const detail = (error as { body?: { detail?: unknown } } | null)?.body?.detail;
  const reason = typeof detail === "string" ? detail : "";
  if (/exhausted balance|user is locked/i.test(`${reason} ${message}`)) {
    return "fal.ai hesabında bakiye kalmadığı için arka plan sesi ayrıştırılamıyor. fal.ai/dashboard/billing adresinden bakiye yükleyebilirsin.";
  }
  if (/FAL_KEY/.test(message)) return "fal bağlantısı yapılandırılmamış.";
  return "Arka plan sesi ayrıştırılamadı.";
}

let bucketPromise: Promise<void> | null = null;

function ensureBucket() {
  bucketPromise ??= (async () => {
    const { error } = await db().storage.createBucket(BACKGROUND_BUCKET, BUCKET_OPTIONS);
    if (!error) return;
    if (!/already exists/i.test(error.message)) throw error;
    const { error: updateError } = await db().storage.updateBucket(BACKGROUND_BUCKET, BUCKET_OPTIONS);
    if (updateError) throw updateError;
  })().catch((error) => {
    bucketPromise = null;
    throw error;
  });
  return bucketPromise;
}

async function readManifest(clipId: string): Promise<BackgroundManifest | null> {
  const { data, error } = await db().storage.from(BACKGROUND_BUCKET).download(`${clipId}/manifest.json`);
  if (error || !data) return null;
  try {
    const parsed = JSON.parse(await data.text()) as BackgroundManifest;
    return parsed && Array.isArray(parsed.stems) ? parsed : null;
  } catch {
    return null;
  }
}

async function writeManifest(clipId: string, manifest: BackgroundManifest) {
  const { error } = await db()
    .storage.from(BACKGROUND_BUCKET)
    .upload(`${clipId}/manifest.json`, Buffer.from(JSON.stringify(manifest)), {
      contentType: "application/json",
      upsert: true,
    });
  if (error) throw error;
}

async function removeManifest(clipId: string) {
  await db()
    .storage.from(BACKGROUND_BUCKET)
    .remove([`${clipId}/manifest.json`]);
}

async function signedStems(paths: string[]): Promise<string[] | null> {
  if (paths.length === 0) return null;
  const { data, error } = await db().storage.from(BACKGROUND_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error || !data) return null;
  const byPath = new Map(data.map((entry) => [entry.path, entry.signedUrl]));
  const urls = paths.map((path) => byPath.get(path)).filter((url): url is string => Boolean(url));
  return urls.length === paths.length ? urls : null;
}

/** Checks a running fal job once: stores the stems as soon as it finishes, otherwise reports it as still pending. */
async function pollSeparation(clipId: string, requestId: string): Promise<BackgroundResult> {
  try {
    const client = falClient();
    const status = await client.queue.status(DEMUCS_ENDPOINT, { requestId, logs: false });
    if (status.status !== "COMPLETED") return { status: "pending" };

    const result = await client.queue.result(DEMUCS_ENDPOINT, { requestId });
    const output = result.data as DemucsOutput | null;
    const stems: string[] = [];
    for (const [name, file] of [
      ["drums", output?.drums],
      ["bass", output?.bass],
      ["other", output?.other],
    ] as const) {
      if (!file?.url) continue;
      const response = await fetch(file.url);
      if (!response.ok) throw new Error(`Demucs stem'i indirilemedi: ${name}`);
      const path = `${clipId}/${name}.mp3`;
      const { error } = await db()
        .storage.from(BACKGROUND_BUCKET)
        .upload(path, Buffer.from(await response.arrayBuffer()), { contentType: "audio/mpeg", upsert: true });
      if (error) throw error;
      stems.push(path);
    }
    if (stems.length === 0) throw new Error("Demucs boş çıktı döndürdü.");

    await writeManifest(clipId, { status: "ready", stems, source: "fal", createdAt: new Date().toISOString() });
    const urls = await signedStems(stems);
    return urls ? { status: "ready", stems: urls } : { status: "unavailable", error: "Arka plan bağlantısı oluşturulamadı." };
  } catch (error) {
    console.error("[background] fal sonucu alınamadı", error);
    await removeManifest(clipId).catch(() => {});
    return { status: "unavailable", error: describeFalFailure(error) };
  }
}

/**
 * Returns signed URLs of the clip's separated stems (music + effects, no voices).
 * Cached forever per clip in Supabase storage; the first request starts a fal Demucs job.
 */
export async function resolveBackgroundStems(
  clipId: string,
  audio: Blob | null,
  clientKey: string,
): Promise<BackgroundResult> {
  const clip = await getClipById(clipId);
  if (!clip) return { status: "unavailable", error: "Klip bulunamadı." };
  if (clip.backgroundUrl) return { status: "ready", stems: [clip.backgroundUrl] };

  try {
    await ensureBucket();
  } catch (error) {
    console.error("[background] depolama kovası hazırlanamadı", error);
    return { status: "unavailable", error: "Arka plan deposu kullanılamıyor." };
  }

  const manifest = await readManifest(clipId);
  if (manifest?.status === "ready" && manifest.stems.length > 0) {
    const urls = await signedStems(manifest.stems);
    if (urls) return { status: "ready", stems: urls };
  }
  if (manifest?.status === "pending" && manifest.requestId) {
    const age = manifest.submittedAt ? Date.now() - new Date(manifest.submittedAt).getTime() : Infinity;
    if (age < PENDING_TTL_MS) return pollSeparation(clipId, manifest.requestId);
    await removeManifest(clipId).catch(() => {});
  }

  if (!allowSubmission(clientKey)) {
    return { status: "unavailable", error: "Çok fazla arka plan isteği gönderildi. Biraz sonra tekrar dene." };
  }

  try {
    const client = falClient();
    let audioUrl: string | null = null;
    if (audio && audio.size > 0) {
      const type = audio.type || "audio/mpeg";
      const name = type.includes("mp4") ? "clip-audio.m4a" : type.includes("webm") ? "clip-audio.webm" : type.includes("wav") ? "clip-audio.wav" : "clip-audio.mp3";
      audioUrl = await client.storage.upload(new File([audio], name, { type }));
    } else if (/^https:\/\//i.test(clip.videoUrl)) {
      // Bazı kliplerde sesi tarayıcıdan çıkarmak mümkün olmazsa kaynak adresi doğrudan verilir.
      audioUrl = clip.videoUrl;
    }
    if (!audioUrl) return { status: "unavailable", error: "Bu klibin sesi ayrıştırma servisine gönderilemedi." };

    const queued = await client.queue.submit(DEMUCS_ENDPOINT, {
      input: {
        audio_url: audioUrl,
        model: "htdemucs",
        stems: ["drums", "bass", "other"],
        output_format: "mp3",
      },
    });
    await writeManifest(clipId, {
      status: "pending",
      stems: [],
      requestId: queued.request_id,
      submittedAt: new Date().toISOString(),
      source: "fal",
      createdAt: new Date().toISOString(),
    });
    return { status: "pending" };
  } catch (error) {
    console.error("[background] ayrıştırma başlatılamadı", error);
    return { status: "unavailable", error: describeFalFailure(error) };
  }
}
