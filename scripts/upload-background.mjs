// Bir klibin ayrıştırılmış arka plan sesini (enstrümantal stem) Supabase deposuna yükler
// ve /api/background rotasının okuyacağı manifest dosyasını yazar.
// Kullanım: node scripts/upload-background.mjs <clipId> <enstrumantal.mp3>
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

export const BACKGROUND_BUCKET = "clip-backgrounds";

const [clipId, filePath] = process.argv.slice(2);
if (!clipId || !filePath || !/^[a-zA-Z0-9_-]{1,120}$/.test(clipId)) {
  console.error("Kullanım: node scripts/upload-background.mjs <clipId> <enstrumantal.mp3>");
  process.exit(1);
}

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error("SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekli.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const bucketOptions = {
  public: false,
  fileSizeLimit: 30 * 1024 * 1024,
  allowedMimeTypes: ["audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/ogg", "application/json"],
};
const { error: bucketError } = await supabase.storage.createBucket(BACKGROUND_BUCKET, bucketOptions);
if (bucketError?.message.match(/already exists/i)) {
  const { error: updateError } = await supabase.storage.updateBucket(BACKGROUND_BUCKET, bucketOptions);
  if (updateError) {
    console.error("Depolama kovası güncellenemedi:", updateError.message);
    process.exit(1);
  }
} else if (bucketError) {
  console.error("Depolama kovası oluşturulamadı:", bucketError.message);
  process.exit(1);
}

const stemPath = `${clipId}/instrumental.mp3`;
const stem = await readFile(filePath);
const upload = await supabase.storage.from(BACKGROUND_BUCKET).upload(stemPath, stem, {
  contentType: "audio/mpeg",
  upsert: true,
});
if (upload.error) {
  console.error("Stem yüklenemedi:", upload.error.message);
  process.exit(1);
}

const manifestPath = `${clipId}/manifest.json`;
const manifest = JSON.stringify({
  status: "ready",
  stems: [stemPath],
  source: "precomputed",
  createdAt: new Date().toISOString(),
});
const manifestUpload = await supabase.storage.from(BACKGROUND_BUCKET).upload(manifestPath, manifest, {
  contentType: "application/json",
  upsert: true,
});
if (manifestUpload.error) {
  console.error("Manifest yazılamadı:", manifestUpload.error.message);
  process.exit(1);
}

console.log(`Arka plan yüklendi: ${clipId} → ${stemPath}`);
