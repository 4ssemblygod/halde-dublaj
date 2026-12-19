import type { RawRecord } from "./normalize";

const MAX_HTML = 1_500_000;
const MAX_REDIRECTS = 3;

export function allowedResolveHosts() {
  return (process.env.CATALOG_RESOLVE_HOSTS || "dublasana.com,www.dublasana.com")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

function isAllowed(url: URL) {
  return url.protocol === "https:" && allowedResolveHosts().includes(url.hostname.toLowerCase());
}

async function fetchHtml(start: string) {
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowed(url)) throw new Error("Bu alan adındaki sayfalar çözümlenemez.");
    const res = await fetch(url, {
      redirect: "manual",
      headers: { Accept: "text/html", "User-Agent": "HaldeDublaj-CatalogImport/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok) throw new Error(`Sayfa ${res.status} döndürdü.`);
    const reader = res.body?.getReader();
    if (!reader) return { html: "", url };
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < MAX_HTML) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    reader.cancel().catch(() => {});
    return { html: new TextDecoder().decode(Buffer.concat(chunks)), url };
  }
  throw new Error("Çok fazla yönlendirme.");
}

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

function meta(html: string, names: string[]) {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name.replace(/[.:]/g, "\\$&")}["'][^>]*content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name.replace(/[.:]/g, "\\$&")}["']`,
      "i",
    );
    const m = html.match(re);
    if (m) return decodeEntities(m[1] ?? m[2]);
  }
  return undefined;
}

function videoObject(html: string): RawRecord | undefined {
  const blocks = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, body] of blocks) {
    try {
      const stack: unknown[] = [JSON.parse(body)];
      while (stack.length) {
        const node = stack.pop();
        if (Array.isArray(node)) stack.push(...node);
        else if (node && typeof node === "object") {
          const obj = node as RawRecord;
          if (obj["@type"] === "VideoObject") return obj;
          if (obj["@graph"]) stack.push(obj["@graph"]);
        }
      }
    } catch {}
  }
  return undefined;
}

/** Reads a catalog page's Open Graph / JSON-LD metadata into a raw catalog record. */
export async function resolvePage(pageUrl: string): Promise<RawRecord> {
  const { html, url } = await fetchHtml(pageUrl);
  const ld = videoObject(html);
  const abs = (v: unknown) => (typeof v === "string" ? new URL(v, url).toString() : undefined);
  const thumb = Array.isArray(ld?.thumbnailUrl) ? ld?.thumbnailUrl[0] : ld?.thumbnailUrl;
  return {
    title: (ld?.name as string) ?? meta(html, ["og:title", "twitter:title"]) ?? html.match(/<title>([^<]+)<\/title>/i)?.[1],
    videoUrl: abs(ld?.contentUrl ?? meta(html, ["og:video:secure_url", "og:video:url", "og:video", "twitter:player:stream"])),
    coverUrl: abs(thumb ?? meta(html, ["og:image", "twitter:image"])),
    description: (ld?.description as string) ?? meta(html, ["og:description", "description"]),
    duration: ld?.duration ?? meta(html, ["video:duration", "og:video:duration"]),
    category: ld?.genre ?? meta(html, ["article:section", "video:tag"]),
    sourceUrl: url.toString(),
    credit: meta(html, ["og:site_name"]),
  };
}
