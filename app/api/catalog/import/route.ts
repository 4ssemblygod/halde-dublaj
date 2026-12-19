import { timingSafeEqual } from "node:crypto";
import { catalogRequest, mapCatalogInput } from "@/lib/catalog-server";

export const runtime = "nodejs";

function authorized(request: Request) {
  const expected = process.env.CATALOG_IMPORT_TOKEN;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || !supplied) return false;
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Yetkisiz içe aktarma isteği." }, { status: 401 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 2_000_000) return Response.json({ error: "İstek boyutu sınırı aşıldı." }, { status: 413 });

  let payload: unknown;
  try {
    const text = await request.text();
    if (text.length > 2_000_000) return Response.json({ error: "İstek boyutu sınırı aşıldı." }, { status: 413 });
    payload = JSON.parse(text);
  } catch {
    return Response.json({ error: "Geçerli JSON bekleniyor." }, { status: 400 });
  }

  const items = Array.isArray(payload) ? payload : payload && typeof payload === "object" && Array.isArray((payload as { clips?: unknown }).clips) ? (payload as { clips: unknown[] }).clips : [payload];
  if (items.length === 0 || items.length > 100) return Response.json({ error: "Bir istekte 1–100 klip gönderin." }, { status: 400 });
  const rows = items.map(mapCatalogInput);
  if (rows.some((row) => row === null)) return Response.json({ error: "Klip alanları geçersiz veya medya alan adı izinli değil." }, { status: 400 });
  const validRows = rows as NonNullable<(typeof rows)[number]>[];
  if (new Set(validRows.map((row) => row.id)).size !== validRows.length) {
    return Response.json({ error: "İstek içinde yinelenen klip kimlikleri var." }, { status: 400 });
  }

  try {
    const ids = validRows.map((row) => row.id).join(",");
    const existingResponse = await catalogRequest(`catalog_clips?select=id,segment_count,speaker_count,analyzed_at&id=in.(${ids})`);
    if (!existingResponse.ok) return Response.json({ error: "Katalog veritabanı okunamadı." }, { status: 502 });
    const existingRows = (await existingResponse.json()) as Array<{
      id: string;
      segment_count: number | null;
      speaker_count: number | null;
      analyzed_at: string | null;
    }>;
    const existingById = new Map(existingRows.map((row) => [row.id, row]));
    const payload = validRows.map((row) => ({
      ...row,
      segment_count: existingById.get(row.id)?.segment_count ?? null,
      speaker_count: existingById.get(row.id)?.speaker_count ?? null,
      analyzed_at: existingById.get(row.id)?.analyzed_at ?? null,
    }));
    const response = await catalogRequest("catalog_clips?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      return Response.json({ error: "Katalog veritabanına yazılamadı." }, { status: 502 });
    }
    const saved = (await response.json()) as unknown[];
    return Response.json({ imported: saved.length });
  } catch {
    return Response.json({ error: "Katalog veritabanı şu anda kullanılamıyor." }, { status: 503 });
  }
}
