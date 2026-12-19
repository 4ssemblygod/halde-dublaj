#!/usr/bin/env node
// Collects dublasana.com catalog records, normalizes them to the Halde Dublaj
// manifest schema, writes JSON, and optionally pushes them to /api/catalog/import.
//
//   node scripts/import-dublasana.mjs --input katalog.json --out manifest.json
//   node scripts/import-dublasana.mjs --urls sayfalar.txt --resolve --out manifest.json
//   node scripts/import-dublasana.mjs --sitemap https://dublasana.com/sitemap.xml --resolve \
//        --push http://localhost:3000 --token "$CATALOG_IMPORT_TOKEN"

import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    input: { type: "string", multiple: true, default: [] },
    urls: { type: "string", multiple: true, default: [] },
    sitemap: { type: "string", multiple: true, default: [] },
    match: { type: "string", default: "/(video|klip|dublaj|izle)/" },
    resolve: { type: "boolean", default: false },
    limit: { type: "string", default: "0" },
    concurrency: { type: "string", default: "3" },
    delay: { type: "string", default: "250" },
    out: { type: "string", default: "dublasana-manifest.json" },
    push: { type: "string" },
    token: { type: "string", default: process.env.CATALOG_IMPORT_TOKEN ?? "" },
    "dry-run": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (args.help || (!args.input.length && !args.urls.length && !args.sitemap.length)) {
  console.log(`Kullanım: node scripts/import-dublasana.mjs [kaynaklar] [seçenekler]

Kaynaklar (birden fazla kez verilebilir):
  --input <dosya>     JSON ([...] / {records:[...]}) veya CSV katalog dışa aktarımı
  --urls <dosya>      Satır başına bir katalog sayfası ya da video URL'si
  --sitemap <url>     sitemap.xml (sitemap index'leri de izlenir)

Seçenekler:
  --match <regex>     Sitemap'ten alınacak yollar (varsayılan: ${args.match})
  --resolve           Sayfaların og:video / JSON-LD bilgilerini bu betikte çöz
  --limit <n>         En fazla n kayıt
  --concurrency <n>   Eşzamanlı istek sayısı (varsayılan 3)
  --delay <ms>        İstekler arası bekleme (varsayılan 250)
  --out <dosya>       Normalize edilmiş JSON çıktısı
  --push <taban-url>  Çıktıyı <taban-url>/api/catalog/import adresine aktar
  --token <anahtar>   CATALOG_IMPORT_TOKEN (ortam değişkeninden de okunur)
  --dry-run           Push sırasında yalnızca önizleme yap`);
  process.exit(args.help ? 0 : 1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = { "User-Agent": "HaldeDublaj-CatalogImport/1.0" };

// ---------- sources ----------

function splitCsvRow(row, d) {
  const cells = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (q) {
      if (ch === '"' && row[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) cells.push(cell), (cell = "");
    else cell += ch;
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

function parseCsv(text) {
  const rows = [];
  let cur = "";
  let q = false;
  for (const ch of text.replace(/^\uFEFF/, "")) {
    if (ch === '"') q = !q;
    if ((ch === "\n" || ch === "\r") && !q) {
      if (cur.trim()) rows.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) rows.push(cur);
  if (rows.length < 2) return [];
  const d = (rows[0].match(/;/g)?.length ?? 0) > (rows[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const keys = splitCsvRow(rows[0], d);
  return rows.slice(1).map((r) => Object.fromEntries(splitCsvRow(r, d).map((v, i) => [keys[i], v])));
}

async function fromInput(path) {
  const text = await readFile(path, "utf8");
  if (/\.csv$/i.test(path)) return parseCsv(text);
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : (data.records ?? data.clips ?? data.items ?? data.data ?? []);
  return list.filter((r) => r && typeof r === "object");
}

async function fromUrls(path) {
  return (await readFile(path, "utf8"))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((url) => ({ url }));
}

async function fromSitemap(url, match, seen = new Set()) {
  if (seen.has(url) || seen.size > 50) return [];
  seen.add(url);
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  const xml = await res.text();
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
  if (/<sitemapindex/i.test(xml)) {
    const nested = [];
    for (const loc of locs) nested.push(...(await fromSitemap(loc, match, seen)));
    return nested;
  }
  return locs.filter((l) => match.test(new URL(l).pathname)).map((u) => ({ url: u }));
}

// ---------- page resolution ----------

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");

function meta(html, names) {
  for (const n of names) {
    const e = n.replace(/[.:]/g, "\\$&");
    const m =
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${e}["'][^>]*content=["']([^"']+)["']`, "i")) ??
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${e}["']`, "i"));
    if (m) return decode(m[1]);
  }
}

function videoObject(html) {
  for (const [, body] of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const stack = [JSON.parse(body)];
      while (stack.length) {
        const n = stack.pop();
        if (Array.isArray(n)) stack.push(...n);
        else if (n && typeof n === "object") {
          if (n["@type"] === "VideoObject") return n;
          if (n["@graph"]) stack.push(n["@graph"]);
        }
      }
    } catch {}
  }
}

async function resolvePage(pageUrl) {
  const res = await fetch(pageUrl, { headers: { ...UA, Accept: "text/html" }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${res.status}`);
  const html = await res.text();
  const base = res.url || pageUrl;
  const ld = videoObject(html) ?? {};
  const abs = (v) => (typeof v === "string" ? new URL(v, base).toString() : undefined);
  return {
    title: ld.name ?? meta(html, ["og:title", "twitter:title"]) ?? html.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim(),
    videoUrl: abs(ld.contentUrl ?? meta(html, ["og:video:secure_url", "og:video:url", "og:video"])),
    coverUrl: abs((Array.isArray(ld.thumbnailUrl) ? ld.thumbnailUrl[0] : ld.thumbnailUrl) ?? meta(html, ["og:image"])),
    description: ld.description ?? meta(html, ["og:description", "description"]),
    duration: ld.duration ?? meta(html, ["video:duration", "og:video:duration"]),
    category: ld.genre ?? meta(html, ["article:section", "video:tag"]),
    sourceUrl: base,
    credit: meta(html, ["og:site_name"]) ?? "dublasana.com",
  };
}

// ---------- normalization ----------

const ALIASES = {
  title: ["title", "name", "baslik", "başlık", "isim"],
  videoUrl: ["videourl", "video_url", "video", "src", "mp4", "contenturl"],
  coverUrl: ["coverurl", "cover_url", "cover", "thumbnail", "thumbnailurl", "thumb", "image", "poster", "kapak"],
  category: ["category", "kategori", "genre", "tags"],
  description: ["description", "aciklama", "açıklama", "desc"],
  duration: ["duration", "sure", "süre"],
  lines: ["lines", "replikler", "segments"],
  sourceUrl: ["sourceurl", "source_url", "source", "page", "permalink", "link", "url"],
  credit: ["credit", "kaynak", "author", "uploader"],
};

function normalize(record) {
  const lower = Object.fromEntries(Object.entries(record).map(([k, v]) => [k.toLowerCase(), v]));
  const out = {};
  for (const [field, keys] of Object.entries(ALIASES)) {
    const hit = keys.find((k) => lower[k] !== undefined && lower[k] !== "");
    if (hit) out[field] = lower[hit];
  }
  if (typeof out.lines === "string") {
    try {
      out.lines = JSON.parse(out.lines);
    } catch {
      delete out.lines;
    }
  }
  if (out.sourceUrl && !out.videoUrl && /\.(mp4|webm|m4v|mov)(\?|$)/i.test(out.sourceUrl)) {
    out.videoUrl = out.sourceUrl;
    delete out.sourceUrl;
  }
  for (const k of ["title", "description", "category", "credit"]) {
    if (Array.isArray(out[k])) out[k] = out[k].join(", ");
    if (typeof out[k] === "string") out[k] = out[k].replace(/\s+/g, " ").trim();
  }
  return out;
}

const keyOf = (r) => {
  const u = r.videoUrl ?? r.sourceUrl;
  if (!u) return JSON.stringify(r);
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/+$/, "")}${x.search}`.toLowerCase();
  } catch {
    return u.toLowerCase();
  }
};

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

// ---------- push ----------

async function push(base, records) {
  const endpoint = new URL("/api/catalog/import", base).toString();
  const batchSize = records.some((r) => !r.videoUrl) ? 50 : 500;
  const totals = { added: 0, duplicates: 0, invalid: 0 };
  for (let i = 0; i < records.length; i += batchSize) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(args.token ? { Authorization: `Bearer ${args.token}` } : {}) },
      body: JSON.stringify({ records: records.slice(i, i + batchSize), dryRun: args["dry-run"] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Aktarım ${res.status}: ${data.error ?? "bilinmeyen hata"}`);
    const added = data.dryRun ? data.items.filter((x) => x.status === "yeni").length : data.added;
    totals.added += added;
    totals.duplicates += data.duplicates;
    totals.invalid += data.invalid;
    console.log(`  parti ${i / batchSize + 1}: ${added} yeni, ${data.duplicates} yinelenen, ${data.invalid} okunamadı`);
  }
  return totals;
}

// ---------- main ----------

const match = new RegExp(args.match, "i");
let raw = [];
for (const p of args.input) raw.push(...(await fromInput(p)));
for (const p of args.urls) raw.push(...(await fromUrls(p)));
for (const s of args.sitemap) raw.push(...(await fromSitemap(s, match)));

let records = raw.map(normalize);
const seen = new Set();
records = records.filter((r) => {
  const k = keyOf(r);
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});
const limit = Number(args.limit);
if (limit > 0) records = records.slice(0, limit);
console.log(`${raw.length} kayıt okundu, ${records.length} benzersiz kayıt.`);

if (args.resolve) {
  const delay = Number(args.delay);
  let done = 0;
  records = await mapLimit(records, Number(args.concurrency) || 3, async (r) => {
    if (r.videoUrl || !r.sourceUrl) return r;
    try {
      const resolved = await resolvePage(r.sourceUrl);
      return { ...Object.fromEntries(Object.entries(resolved).filter(([, v]) => v)), ...r };
    } catch (e) {
      console.warn(`  çözümlenemedi: ${r.sourceUrl} (${e.message})`);
      return r;
    } finally {
      done++;
      if (done % 10 === 0) console.log(`  ${done}/${records.length} sayfa işlendi`);
      await sleep(delay);
    }
  });
}

await writeFile(args.out, JSON.stringify({ source: "dublasana.com", generatedAt: new Date().toISOString(), records }, null, 2));
console.log(`Manifest yazıldı: ${args.out} (${records.length} kayıt, ${records.filter((r) => r.videoUrl).length} video bağlantılı)`);

if (args.push) {
  const t = await push(args.push, records);
  console.log(`Toplam: ${t.added} yeni, ${t.duplicates} yinelenen, ${t.invalid} okunamadı.`);
}
