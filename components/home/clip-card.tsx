"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { Clock, MessageSquareQuote, Mic } from "lucide-react";
import type { Clip, Difficulty } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  Kolay: "border-border text-muted-foreground",
  Orta: "border-primary/60 text-foreground",
  Zor: "border-record/70 text-foreground",
};

export function ClipCard({ clip }: { clip: Clip }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [mediaError, setMediaError] = useState(false);
  const isLocal = clip.coverUrl.startsWith("/");
  const segmentCount = clip.segmentCount ?? (clip.lines.length > 0 ? clip.lines.length : null);
  const speakerCount = clip.speakerCount ?? (clip.lines.length > 0 ? new Set(clip.lines.map((line) => line.character)).size : null);

  const startPreview = () => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.play().catch(() => {});
  };
  const stopPreview = () => videoRef.current?.pause();

  return (
    <article
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/60"
      onMouseEnter={startPreview}
      onMouseLeave={stopPreview}
    >
      <div className="relative aspect-video overflow-hidden bg-muted">
        <Image
          src={clip.coverUrl}
          alt={`${clip.title} kapak görseli`}
          fill
          sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw"
          unoptimized={!isLocal}
          className={cn("object-cover transition-opacity", mediaError ? "" : "group-hover:opacity-0")}
        />
        <video
          ref={videoRef}
          src={clip.videoUrl}
          onError={() => setMediaError(true)}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          className={cn("absolute inset-0 size-full object-cover opacity-0 transition-opacity", mediaError ? "hidden" : "group-hover:opacity-100")}
        />
        <span className="absolute top-3 left-3 rounded-md bg-background/85 px-2 py-1 text-xs font-semibold">
          {clip.category}
        </span>
        {mediaError && (
          <div className="absolute inset-x-3 bottom-3 rounded-md bg-background/90 px-3 py-2 text-xs text-foreground">
            Video kaynağı açılamadı; kapak gösteriliyor. <a href={clip.videoUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">Kaynağı aç</a>
          </div>
        )}
        {!mediaError && <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-md bg-background/85 px-2 py-1 text-xs font-medium tabular-nums">
          <Clock className="size-3" aria-hidden="true" />
          {formatTime(clip.duration)}
        </span>}
        {clip.origin === "kullanici" && (
          <span className="absolute top-3 right-3 rounded-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground">
            Senin klibin
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <h3 className="font-heading text-lg font-bold text-balance">{clip.title}</h3>
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{clip.description}</p>
        </div>
        <div className="mt-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MessageSquareQuote className="size-4" aria-hidden="true" />
              {segmentCount === null ? "Analiz bekleniyor" : `${segmentCount} replik`}
              {speakerCount !== null && <span>· {speakerCount} kişi</span>}
            </span>
            <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", DIFFICULTY_STYLES[clip.difficulty])}>
              {clip.difficulty}
            </span>
          </div>
          <Link
            href={`/studyo/${clip.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Mic className="size-4" aria-hidden="true" />
            Dublajla
            <span className="sr-only">: {clip.title}</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
