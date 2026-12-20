import { readFile } from "node:fs/promises";
import path from "node:path";
import { getClipById, isAllowedMediaUrl } from "@/lib/catalog-server";
import { getDublasanaClip } from "@/lib/dublasana-clips";

const LOCAL_MEDIA = /^\/clips\/[a-z0-9-]+\.(mp4|webm|mov)$/i;

function asciiFileName(title: string, id: string) {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", Ö: "o", Ş: "s", Ü: "u" };
  const slug = title
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (char) => map[char] ?? char)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || id.replace(/[^a-zA-Z0-9_-]/g, "") || "klip"}.mp4`;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(id)) return Response.json({ error: "Geçersiz klip." }, { status: 400 });
  const clip = await getClipById(id);
  if (!clip) return Response.json({ error: "Klip bulunamadı." }, { status: 404 });

  const fileName = asciiFileName(clip.title, clip.id);
  const encodedName = encodeURIComponent(`${clip.title}.mp4`.replace(/[\\/\r\n"]+/g, " ").slice(0, 120));

  if (LOCAL_MEDIA.test(clip.videoUrl)) {
    const filePath = path.join(process.cwd(), "public", clip.videoUrl);
    try {
      const file = await readFile(filePath);
      return new Response(new Uint8Array(file), {
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": String(file.byteLength),
          "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${encodedName}`,
          "Cache-Control": "public, max-age=3600",
        },
      });
    } catch {
      return Response.json({ error: "Video bulunamadı." }, { status: 404 });
    }
  }

  // Yalnızca katalogdaki bilinen kaynaklar indirilebilir; istekteki adres kullanılmaz.
  const source = getDublasanaClip(clip.id)?.videoUrl ?? clip.videoUrl;
  if (!isAllowedMediaUrl(source)) return Response.json({ error: "Bu video indirilemez." }, { status: 404 });

  let upstream: Response;
  try {
    upstream = await fetch(source, { signal: _request.signal, cache: "no-store" });
  } catch {
    return Response.json({ error: "Video kaynağına ulaşılamadı." }, { status: 502 });
  }
  if (!upstream.ok || !upstream.body) return Response.json({ error: "Video kaynağı yanıt vermedi." }, { status: 502 });

  const headers = new Headers({
    "Content-Type": upstream.headers.get("content-type") ?? "video/mp4",
    "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${encodedName}`,
    "Cache-Control": "public, max-age=3600",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return new Response(upstream.body, { headers });
}
