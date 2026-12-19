import { CATEGORIES, type Category, type Clip, type DubLine } from "../types";
import { estimateDifficulty } from "../utils";

export type RawRecord = Record<string, unknown>;

export interface NormalizedItem {
  key: string;
  clip?: Clip;
  /** Catalog page that still needs its media URLs resolved. */
  pageUrl?: string;
  error?: string;
}

const MEDIA_EXT = /\.(mp4|webm|m4v|mov)(\?|#|$)/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|avif|gif)(\?|#|$)/i;

const FIELD_ALIASES = {
  title: ["title", "name", "baslik", "başlık", "isim", "ad"],
  video: ["videoUrl", "video_url", "video", "src", "mp4", "media", "contentUrl", "file"],
  cover: ["coverUrl", "cover_url", "cover", "thumbnail", "thumbnailUrl", "thumb", "image", "poster", "kapak"],
  category: ["category", "kategori", "genre", "tur", "tür", "tags", "etiket"],
  description: ["description", "aciklama", "açıklama", "desc", "summary", "ozet"],
  duration: ["duration", "sure", "süre", "length"],
  lines: ["lines", "replikler", "dialogues", "subtitles", "segments"],
  source: ["sourceUrl", "source_url", "source", "page", "pageUrl", "permalink", "link", "url"],
  credit: ["credit", "kaynak", "author", "yukleyen", "uploader"],
} as const;

function pick(record: RawRecord, field: keyof typeof FIELD_ALIASES) {
  const lower = new Map(Object.keys(record).map((k) => [k.toLowerCase(), k]));
  for (const alias of FIELD_ALIASES[field]) {
    const key = lower.get(alias.toLowerCase());
    if (key !== undefined && record[key] !== undefined && record[key] !== null && record[key] !== "") return record[key];
  }
  return undefined;
}

const str = (v: unknown, max: number) =>
  (Array.isArray(v) ? v.join(", ") : typeof v === "string" || typeof v === "number" ? String(v) : "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function canonicalKey(url: string) {
  try {
    const u = new URL(url);
    u.hash = "";
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    ["utm_source", "utm_medium", "utm_campaign", "ref"].forEach((p) => u.searchParams.delete(p));
    return `${u.hostname}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

export function isMediaUrl(url: string) {
  return MEDIA_EXT.test(url);
}

export function mapCategory(value: unknown): Category {
  const v = str(value, 200).toLocaleLowerCase("tr");
  const exact = CATEGORIES.find((c) => c.toLocaleLowerCase("tr") === v);
  if (exact) return exact;
  if (/komedi|comedy|mizah|komik|funny/.test(v)) return "Komedi";
  if (/anime|manga/.test(v)) return "Anime";
  if (/oyun|game|gaming/.test(v)) return "Oyun";
  if (/film|dizi|movie|series|sinema|tv/.test(v)) return "Film/Dizi";
  return "Viral";
}

export function parseDuration(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : 0;
  const v = str(value, 40);
  if (!v) return 0;
  const iso = v.match(/^P(?:T)?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/i);
  if (iso) return Number(iso[1] ?? 0) * 3600 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0);
  const parts = v.split(":").map(Number);
  if (parts.every((n) => Number.isFinite(n))) return parts.reduce((acc, n) => acc * 60 + n, 0);
  const n = Number.parseFloat(v.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function normalizeLines(value: unknown): DubLine[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 200)
    .map((raw, i): DubLine | null => {
      if (!raw || typeof raw !== "object") return null;
      const r = raw as RawRecord;
      const start = parseDuration(r.start ?? r.baslangic ?? r.from);
      const end = parseDuration(r.end ?? r.bitis ?? r.to);
      const text = str(r.text ?? r.metin ?? r.transcript, 160);
      const speaker = str(r.speaker ?? r.konusmaci ?? r.character ?? r.karakter, 30) || "Konuşmacı 1";
      if (!(end > start)) return null;
      return { id: `l${i + 1}`, start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100, character: speaker, speaker, text };
    })
    .filter((l): l is DubLine => l !== null)
    .sort((a, b) => a.start - b.start);
}

function hash(input: string) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function slugify(text: string) {
  return text
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function titleFromUrl(url: string) {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
    const name = decodeURIComponent(last).replace(MEDIA_EXT, "").replace(/[-_]+/g, " ").trim();
    return name ? name.charAt(0).toLocaleUpperCase("tr") + name.slice(1) : "İsimsiz klip";
  } catch {
    return "İsimsiz klip";
  }
}

export function normalizeRecord(record: RawRecord): NormalizedItem {
  const explicitVideo = safeUrl(pick(record, "video"));
  const source = safeUrl(pick(record, "source"));
  const video = explicitVideo ?? (source && isMediaUrl(source) ? source : null);
  const sourceUrl = source && source !== video ? source : undefined;

  if (!video) {
    if (sourceUrl) return { key: canonicalKey(sourceUrl), pageUrl: sourceUrl };
    return { key: hash(JSON.stringify(record)).slice(0, 10), error: "Video bağlantısı bulunamadı." };
  }

  const coverRaw = safeUrl(pick(record, "cover"));
  const lines = normalizeLines(pick(record, "lines"));
  const lastEnd = lines.at(-1)?.end ?? 0;
  const duration = Math.max(parseDuration(pick(record, "duration")), lastEnd);
  const title = str(pick(record, "title"), 80) || titleFromUrl(sourceUrl ?? video);
  const key = canonicalKey(video);

  return {
    key,
    clip: {
      id: `katalog-${slugify(title) || "klip"}-${hash(key)}`,
      title,
      category: mapCategory(pick(record, "category")),
      description: str(pick(record, "description"), 300) || "Katalogdan aktarılan klip.",
      videoUrl: video,
      coverUrl: coverRaw && (IMAGE_EXT.test(coverRaw) || !isMediaUrl(coverRaw)) ? coverRaw : "/clips/kopruda-ayrilik.jpg",
      duration: Math.round(duration * 100) / 100,
      difficulty: estimateDifficulty(lines),
      lines,
      origin: "katalog",
      credit: str(pick(record, "credit"), 120) || undefined,
      sourceUrl,
    },
  };
}

function splitCsvRow(row: string, delimiter: string) {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (quoted) {
      if (ch === '"' && row[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      cells.push(cell);
      cell = "";
    } else cell += ch;
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

/** Splits CSV text into rows, keeping newlines that appear inside quoted cells. */
function csvRows(text: string) {
  const rows: string[] = [];
  let current = "";
  let quoted = false;
  for (const ch of text.replace(/^\uFEFF/, "")) {
    if (ch === '"') quoted = !quoted;
    if ((ch === "\n" || ch === "\r") && !quoted) {
      if (current.trim()) rows.push(current);
      current = "";
    } else current += ch;
  }
  if (current.trim()) rows.push(current);
  return rows;
}

export function parseCsv(text: string): RawRecord[] {
  const rows = csvRows(text);
  if (rows.length < 2) return [];
  const header = rows[0];
  const delimiter = (header.match(/;/g)?.length ?? 0) > (header.match(/,/g)?.length ?? 0) ? ";" : header.includes("\t") ? "\t" : ",";
  const keys = splitCsvRow(header, delimiter);
  return rows.slice(1).map((row) => {
    const cells = splitCsvRow(row, delimiter);
    const record: RawRecord = {};
    keys.forEach((k, i) => {
      if (!k) return;
      const value = cells[i] ?? "";
      if (/^(lines|replikler)$/i.test(k) && value.startsWith("[")) {
        try {
          record[k] = JSON.parse(value);
          return;
        } catch {}
      }
      record[k] = value;
    });
    return record;
  });
}

/** One entry per line: a URL, a JSON object, or "title | video | cover | category". */
export function parseList(text: string): RawRecord[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l): RawRecord => {
      if (l.startsWith("{")) {
        try {
          return JSON.parse(l) as RawRecord;
        } catch {}
      }
      if (l.includes("|")) {
        const [title, video, cover, category] = l.split("|").map((p) => p.trim());
        return { title, videoUrl: video, coverUrl: cover, category };
      }
      return { url: l };
    });
}

export function parseJson(text: string): RawRecord[] {
  const data = JSON.parse(text) as unknown;
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? ((data as RawRecord).records ?? (data as RawRecord).clips ?? (data as RawRecord).items ?? (data as RawRecord).data)
      : null;
  if (!Array.isArray(list)) throw new Error("JSON bir kayıt dizisi ya da { records: [...] } olmalı.");
  return list.filter((r): r is RawRecord => Boolean(r) && typeof r === "object");
}
