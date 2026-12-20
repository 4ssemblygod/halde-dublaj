export const MEDIA_CHUNK_BYTES = 2 * 1024 * 1024;

export function isRemoteMediaUrl(url: string) {
  return /^https?:\/\//i.test(url);
}

export function mediaProxyUrl(src: string) {
  return `/api/media?src=${encodeURIComponent(src)}`;
}

/**
 * Remote clips (dublasana) are served without CORS headers, so the browser
 * cannot draw them to canvas or route them through WebAudio. Copy the file
 * through our own chunked proxy and return a same-origin blob.
 */
export async function fetchRemoteVideoBlob(src: string, onProgress?: (ratio: number) => void): Promise<Blob> {
  const parts: BlobPart[] = [];
  let type = "video/mp4";
  let total: number | null = null;
  let received = 0;

  while (total === null || received < total) {
    const start = received;
    const response = await fetch(mediaProxyUrl(src), {
      headers: { Range: `bytes=${start}-${start + MEDIA_CHUNK_BYTES - 1}` },
    });
    if (!response.ok && response.status !== 206) throw new Error("Video indirilemedi.");
    type = response.headers.get("content-type") ?? type;
    const range = response.headers.get("content-range") ?? "";
    const match = /\/(\d+)$/.exec(range);
    if (match) total = Number(match[1]);
    const chunk = await response.arrayBuffer();
    if (chunk.byteLength === 0) break;
    parts.push(chunk);
    received += chunk.byteLength;
    if (total !== null) onProgress?.(Math.min(1, received / total));
    if (!match && response.status === 200) break;
  }

  return new Blob(parts, { type });
}
