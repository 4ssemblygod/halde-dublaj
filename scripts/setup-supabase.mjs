import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import tls from "node:tls";
import pg from "pg";

const projectRoot = resolve(import.meta.dirname, "..");
const connectionString = process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL;
const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
const buckets = [
  {
    id: "dub-takes",
    fileSizeLimit: 6 * 1024 * 1024,
    allowedMimeTypes: ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg"],
  },
  {
    id: "clip-backgrounds",
    fileSizeLimit: 30 * 1024 * 1024,
    allowedMimeTypes: ["audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/ogg", "application/json"],
  },
];

if (!connectionString || !supabaseUrl || !serviceKey) {
  console.error("POSTGRES_URL, SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekli.");
  process.exit(1);
}

const sql = await readFile(resolve(projectRoot, "supabase/schema.sql"), "utf8");
// Supabase's database certificate chains to "Supabase Root 2021 CA", which is not
// in the system trust store; sslmode in the URL would also override this ssl config.
const parsed = new URL(connectionString);
parsed.searchParams.delete("sslmode");
const supabaseRoot = await readFile(resolve(projectRoot, "supabase/supabase-root-2021-ca.crt"), "utf8");
const ca = [...tls.rootCertificates, supabaseRoot];
const client = new pg.Client({ connectionString: parsed.toString(), ssl: { rejectUnauthorized: true, ca } });
await client.connect();
try {
  await client.query("begin");
  await client.query(sql);
  await client.query("commit");
  console.log("Şema uygulandı.");
} catch (error) {
  await client.query("rollback").catch(() => {});
  throw error;
} finally {
  await client.end();
}

const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
for (const bucket of buckets) {
  const existing = await fetch(`${supabaseUrl}/storage/v1/bucket/${bucket.id}`, { headers });
  if (existing.ok) {
    console.log(`Depolama kovası hazır: ${bucket.id}`);
    continue;
  }
  const created = await fetch(`${supabaseUrl}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: bucket.id,
      name: bucket.id,
      public: false,
      file_size_limit: bucket.fileSizeLimit,
      allowed_mime_types: bucket.allowedMimeTypes,
    }),
  });
  if (!created.ok) {
    console.error("Depolama kovası oluşturulamadı:", created.status, await created.text());
    process.exit(1);
  }
  console.log(`Depolama kovası oluşturuldu: ${bucket.id}`);
}
