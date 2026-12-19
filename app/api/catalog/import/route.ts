import { timingSafeEqual } from "node:crypto";
import type { Clip } from "@/lib/types";
import {
  normalizeRecord,
  parseCsv,
  parseJson,
  parseList,
  type NormalizedItem,
  type RawRecord,
} from "@/lib/catalog/normalize";
import { resolvePage } from "@/lib/catalog/resolve";
import { addToCatalog, hasCatalogKey, hasSourceUrl, listCatalog } from "@/lib/catalog/store";

export const maxDuration = 60;

const MAX_BODY = 2 * 1024 * 1024;
const MAX_RECORDS = 500;
const MAX_RESOLVES = 50;

type ItemStatus = "yeni" | "yinelenen" | "gecersiz";
interface ImportItem {
  status: ItemStatus;
  key: string;
  clip?: Clip;
  reason?: string;
  sourceUrl?: string;
}

function requiresToken() {
  return Boolean(process.env.CATALOG_IMPORT_TOKEN) || process.env.NODE_ENV === "production";
}

function authorized(request: Request) {
  const expected = process.env.CATALOG_IMPORT_TOKEN;
  if (!expected) return process.env.NODE_ENV !== "production";
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export async function GET() {
  return Response.json({ clips: listCatalog(), requiresToken: requiresToken() });
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Aktarım anahtarı geçersiz veya eksik." }, { status: 401 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) {
    return Response.json({ error: "İstek çok büyük." }, { status: 413 });
  }

  let body: { records?: unknown; csv?: unknown; text?: unknown; json?: unknown; dryRun?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return Response.json({ error: "İstek çok büyük." }, { status: 413 });
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  let records: RawRecord[] = [];
  try {
    if (Array.isArray(body.records)) records.push(...body.records.filter((r): r is RawRecord => Boolean(r) && typeof r === "object"));
    if (typeof body.json === "string" && body.json.trim()) records.push(...parseJson(body.json));
    if (typeof body.csv === "string" && body.csv.trim()) records.push(...parseCsv(body.csv));
    if (typeof body.text === "string" && body.text.trim()) records.push(...parseList(body.text));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Manifest okunamadı." }, { status: 400 });
  }
  if (records.length === 0) return Response.json({ error: "Aktarılacak kayıt bulunamadı." }, { status: 400 });
  if (records.length > MAX_RECORDS) {
    return Response.json({ error: `Tek seferde en fazla ${MAX_RECORDS} kayıt aktarılabilir.` }, { status: 413 });
  }

  const dryRun = body.dryRun === true;
  let resolves = 0;
  const normalized = await mapLimit(records, 4, async (record): Promise<NormalizedItem> => {
    const item = normalizeRecord(record);
    if (!item.pageUrl) return item;
    if (hasSourceUrl(item.pageUrl)) return item;
    if (resolves++ >= MAX_RESOLVES) return { ...item, error: "Bu istekte çözümlenebilecek sayfa sınırı aşıldı." };
    try {
      const resolved = normalizeRecord({ ...record, ...(await resolvePage(item.pageUrl)) });
      return resolved.clip ? resolved : { ...item, error: "Sayfada video bağlantısı bulunamadı." };
    } catch (error) {
      return { ...item, error: error instanceof Error ? error.message : "Sayfa okunamadı." };
    }
  });

  const seen = new Set<string>();
  const items = normalized.map<ImportItem>((item) => {
    if (item.pageUrl && !item.clip && hasSourceUrl(item.pageUrl)) {
      return { status: "yinelenen", key: item.key, sourceUrl: item.pageUrl, reason: "Zaten galeride." };
    }
    if (!item.clip) return { status: "gecersiz", key: item.key, sourceUrl: item.pageUrl, reason: item.error };
    const dupe =
      seen.has(item.key) ||
      hasCatalogKey(item.key) ||
      (item.clip.sourceUrl ? hasSourceUrl(item.clip.sourceUrl) : false);
    seen.add(item.key);
    if (dupe) return { status: "yinelenen", key: item.key, clip: item.clip, reason: "Zaten galeride." };
    if (!dryRun) addToCatalog(item.key, item.clip);
    return { status: "yeni", key: item.key, clip: item.clip };
  });

  const count = (s: ItemStatus) => items.filter((i) => i.status === s).length;
  return Response.json({
    dryRun,
    items,
    added: dryRun ? 0 : count("yeni"),
    duplicates: count("yinelenen"),
    invalid: count("gecersiz"),
  });
}
