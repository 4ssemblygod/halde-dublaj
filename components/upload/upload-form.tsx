"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent } from "react";
import { FileVideo, ImageIcon, UploadCloud, X } from "lucide-react";
import { addUserClip } from "@/lib/clip-store";
import { CATEGORIES, type Category, type DubLine } from "@/lib/types";
import { cn, createId, estimateDifficulty } from "@/lib/utils";
import { TimelineEditor, validateLines } from "./timeline-editor";

const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const ACCEPTED_VIDEO = ["video/mp4", "video/webm"];

const inputClass =
  "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring";

interface VideoFile {
  url: string;
  name: string;
  duration: number;
}

function readDuration(url: string) {
  return new Promise<number>((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve(v.duration);
    v.onerror = () => reject(new Error("Video okunamadı."));
    v.src = url;
  });
}

function captureFrame(url: string, at: number) {
  return new Promise<string>((resolve) => {
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.src = url;
    v.onloadeddata = () => {
      v.currentTime = Math.min(at, v.duration / 2);
    };
    v.onseeked = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = Math.round((640 * v.videoHeight) / (v.videoWidth || 640)) || 360;
      canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    v.onerror = () => resolve("");
  });
}

export function UploadForm() {
  const router = useRouter();
  const [video, setVideo] = useState<VideoFile | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("Komedi");
  const [description, setDescription] = useState("");
  const [cover, setCover] = useState<string | null>(null);
  const [lines, setLines] = useState<DubLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [triedSubmit, setTriedSubmit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleVideo = async (file: File | undefined) => {
    setVideoError(null);
    if (!file) return;
    if (!ACCEPTED_VIDEO.includes(file.type)) {
      setVideoError("Yalnızca .mp4 veya .webm dosyaları desteklenir.");
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setVideoError("Dosya 200 MB sınırını aşıyor.");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const duration = await readDuration(url);
      if (video) URL.revokeObjectURL(video.url);
      setVideo({ url, name: file.name, duration });
      setLines([]);
      if (!title) setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 80));
    } catch {
      URL.revokeObjectURL(url);
      setVideoError("Video okunamadı. Başka bir dosya dene.");
    }
  };

  const handleCover = (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    if (cover?.startsWith("blob:")) URL.revokeObjectURL(cover);
    setCover(URL.createObjectURL(file));
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    handleVideo(e.dataTransfer.files[0]);
  };

  const lineErrors = video ? validateLines(lines, video.duration) : {};
  const errors = {
    video: !video ? "Bir video yükle." : null,
    title: title.trim().length === 0 ? "Başlık gerekli." : null,
    lines: lines.length === 0 ? "En az bir replik ekle." : Object.keys(lineErrors).length > 0 ? "Hatalı replikleri düzelt." : null,
  };
  const isValid = !errors.video && !errors.title && !errors.lines;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTriedSubmit(true);
    if (!isValid || !video) return;
    setSubmitting(true);
    const sorted = [...lines].sort((a, b) => a.start - b.start);
    const coverUrl = cover ?? (await captureFrame(video.url, sorted[0]?.start ?? 1));
    const id = createId("klip");
    addUserClip({
      id,
      title: title.trim(),
      category,
      description: description.trim() || "Kullanıcı tarafından yüklenen klip.",
      videoUrl: video.url,
      coverUrl: coverUrl || "/clips/kopruda-ayrilik.jpg",
      duration: video.duration,
      difficulty: estimateDifficulty(sorted),
      lines: sorted.map((l) => ({ ...l, character: l.character.trim() || "Karakter", text: l.text.trim() })),
      origin: "kullanici",
      fileName: video.name,
    });
    router.push(`/studyo/${id}`);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-8">
      <section aria-labelledby="video-baslik" className="flex flex-col gap-3">
        <h2 id="video-baslik" className="font-heading text-lg font-bold">
          1. Video
        </h2>
        {video ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
            <span className="flex min-w-0 items-center gap-3">
              <FileVideo className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate text-sm font-medium">{video.name}</span>
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="shrink-0 rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted"
            >
              Değiştir
            </button>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors",
              dragging ? "border-primary bg-primary/10" : "border-border bg-card",
            )}
          >
            <UploadCloud className="size-10 text-muted-foreground" aria-hidden="true" />
            <p className="font-semibold">Videonu buraya sürükle bırak</p>
            <p className="text-sm text-muted-foreground">.mp4 veya .webm · en fazla 200 MB</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-2 inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Dosya Seç
            </button>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm"
          className="sr-only"
          aria-label="Video dosyası seç"
          onChange={(e) => {
            handleVideo(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {(videoError || (triedSubmit && errors.video)) && (
          <p role="alert" className="text-sm text-record">
            {videoError ?? errors.video}
          </p>
        )}
      </section>

      <section aria-labelledby="bilgi-baslik" className="flex flex-col gap-4">
        <h2 id="bilgi-baslik" className="font-heading text-lg font-bold">
          2. Klip bilgileri
        </h2>
        <div className="grid gap-4 md:grid-cols-[1fr_220px]">
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Başlık
              <input
                className={inputClass}
                value={title}
                maxLength={80}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Örn. Köprüde Ayrılık"
                aria-invalid={Boolean(triedSubmit && errors.title)}
                required
              />
              {triedSubmit && errors.title && <span className="text-record">{errors.title}</span>}
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Kategori
              <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Açıklama
              <textarea
                className={`${inputClass} h-24 resize-none py-2 leading-relaxed`}
                value={description}
                maxLength={300}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Sahne hakkında kısa bir açıklama"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5 text-sm font-medium">
            <span id="kapak-etiket">Kapak görseli (opsiyonel)</span>
            <label
              aria-labelledby="kapak-etiket"
              className="relative flex aspect-video cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border border-dashed border-border bg-card text-muted-foreground hover:bg-muted md:aspect-auto md:flex-1"
            >
              {cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cover} alt="Seçilen kapak görseli" className="absolute inset-0 size-full object-cover" />
              ) : (
                <>
                  <ImageIcon className="size-6" aria-hidden="true" />
                  <span className="px-3 text-center text-xs">Seçmezsen videodan otomatik alınır</span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => handleCover(e.target.files?.[0])}
              />
            </label>
            {cover && (
              <button
                type="button"
                onClick={() => setCover(null)}
                className="inline-flex items-center gap-1 self-start text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" aria-hidden="true" />
                Kapağı kaldır
              </button>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="replik-baslik" className="flex flex-col gap-4">
        <h2 id="replik-baslik" className="font-heading text-lg font-bold">
          3. Replikler ve zaman çizelgesi
        </h2>
        {video ? (
          <TimelineEditor videoUrl={video.url} duration={video.duration} lines={lines} onChange={setLines} errors={lineErrors} />
        ) : (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            Replikleri işaretlemek için önce bir video yükle.
          </p>
        )}
        {triedSubmit && errors.lines && video && (
          <p role="alert" className="text-sm text-record">
            {errors.lines}
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-6">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {submitting ? "Hazırlanıyor…" : "Kaydet ve Dublajla"}
        </button>
      </div>
    </form>
  );
}
