"use client";

/** Klibin ses izini ayrıştırma servisine gönderilecek küçük bir ses dosyasına çevirir; başarısız olursa null döner. */
export async function exportClipAudio(videoBlob: Blob, audioContext: AudioContext): Promise<Blob | null> {
  try {
    const buffer = await audioContext.decodeAudioData(await videoBlob.arrayBuffer());
    const mb = await import("mediabunny");
    const codec: "aac" | "opus" | null = (await mb.canEncodeAudio("aac"))
      ? "aac"
      : (await mb.canEncodeAudio("opus"))
        ? "opus"
        : null;
    if (!codec) return null;
    const output = new mb.Output({
      format: codec === "aac" ? new mb.Mp4OutputFormat() : new mb.WebMOutputFormat(),
      target: new mb.BufferTarget(),
    });
    const source = new mb.AudioBufferSource({
      codec,
      quality: new mb.Quality({ bitrate: codec === "aac" ? 128_000 : 96_000 }),
    });
    output.addAudioTrack(source);
    await output.start();
    await source.add(buffer);
    source.close();
    await output.finalize();
    const data = output.target.buffer;
    if (!data) return null;
    return new Blob([data], { type: codec === "aac" ? "audio/mp4" : "audio/webm" });
  } catch (error) {
    console.warn("[background] klip sesi çıkarılamadı", error);
    return null;
  }
}

export function audioFileName(blob: Blob) {
  if (blob.type.includes("mp4")) return "clip-audio.m4a";
  if (blob.type.includes("webm")) return "clip-audio.webm";
  if (blob.type.includes("wav")) return "clip-audio.wav";
  return "clip-audio.mp3";
}
