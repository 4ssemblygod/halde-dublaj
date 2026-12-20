import { getClipById } from "@/lib/catalog-server";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(id)) return Response.json({ error: "Geçersiz klip." }, { status: 400 });
  const clip = await getClipById(id);
  if (!clip) return Response.json({ error: "Klip bulunamadı." }, { status: 404 });
  return Response.json({ clip }, { headers: { "Cache-Control": "no-store" } });
}
