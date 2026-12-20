import { isAllowedMediaUrl } from "@/lib/catalog-server";
import { getDublasanaClips } from "@/lib/dublasana-clips";
import { MEDIA_CHUNK_BYTES } from "@/lib/media";

let allowedSources: Set<string> | null = null;

function catalogSources() {
  if (!allowedSources) allowedSources = new Set(getDublasanaClips().map((clip) => clip.videoUrl));
  return allowedSources;
}

// Responses are capped to one chunk so large clips stay under serverless
// response limits; players continue with follow-up Range requests.
function clampRange(header: string | null): string | null {
  if (!header) return `bytes=0-${MEDIA_CHUNK_BYTES - 1}`;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;
  if (!rawStart) {
    const suffix = Math.min(Number(rawEnd), MEDIA_CHUNK_BYTES);
    return suffix > 0 ? `bytes=-${suffix}` : null;
  }
  const start = Number(rawStart);
  const requestedEnd = rawEnd ? Number(rawEnd) : start + MEDIA_CHUNK_BYTES - 1;
  const end = Math.min(requestedEnd, start + MEDIA_CHUNK_BYTES - 1);
  return end >= start ? `bytes=${start}-${end}` : null;
}

export async function GET(request: Request) {
  const src = new URL(request.url).searchParams.get("src") ?? "";
  if (!isAllowedMediaUrl(src) || !catalogSources().has(src)) {
    return Response.json({ error: "Bu medya adresi izinli değil." }, { status: 404 });
  }
  const range = clampRange(request.headers.get("range"));
  if (!range) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */*" } });

  let upstream: Response;
  try {
    upstream = await fetch(src, { headers: { Range: range }, signal: request.signal, cache: "no-store" });
  } catch {
    return Response.json({ error: "Medya kaynağına ulaşılamadı." }, { status: 502 });
  }
  if (upstream.status === 416) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": upstream.headers.get("content-range") ?? "bytes */*" },
    });
  }
  if (!upstream.ok || !upstream.body) {
    return Response.json({ error: "Medya kaynağı yanıt vermedi." }, { status: 502 });
  }

  const headers = new Headers({ "Cache-Control": "public, max-age=3600" });
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
