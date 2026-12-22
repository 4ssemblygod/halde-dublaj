"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock, Download, ExternalLink, MessageSquareQuote, Mic } from "lucide-react";
import type { Clip, Difficulty } from "@/lib/types";
import { clipCast, cn, formatTime } from "@/lib/utils";
import { ClipThumb } from "@/components/media/clip-thumb";

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  Kolay: "border-border text-muted-foreground",
  Orta: "border-primary/60 text-foreground",
  Zor: "border-record/70 text-foreground",
};

export function ClipCard({ clip }: { clip: Clip }) {
  const [hovered, setHovered] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const segmentCount = clip.segmentCount ?? (clip.lines.length > 0 ? clip.lines.length : null);
  const speakerCount = clip.speakerCount ?? (clip.lines.length > 0 ? clipCast(clip).length : null);
  const sourceUrl = clip.credit?.match(/https?:\/\/\S+/)?.[0];
  const sourceHost = sourceUrl ? new URL(sourceUrl).hostname.replace(/^www\./, "") : null;

  return (
    <article
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/60"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="relative aspect-video overflow-hidden bg-muted">
        <ClipThumb
          coverUrl={clip.coverUrl}
          videoUrl={clip.videoUrl}
          title={clip.title}
          playing={hovered}
          onError={() => setMediaError(true)}
          className="absolute inset-0"
        />
        <span className="absolute top-3 left-3 rounded-md bg-background/85 px-2 py-1 text-xs font-semibold">
          {clip.category}
        </span>
        {mediaError && (
          <div className="absolute inset-x-3 bottom-3 rounded-md bg-background/90 px-3 py-2 text-xs text-foreground">
            Video kaynağı açılamadı. <a href={clip.videoUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">Kaynağı aç</a>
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
          {sourceUrl && sourceHost && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex w-fit items-center gap-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Kaynak: {sourceHost}
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          )}
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <MessageSquareQuote className="size-4" aria-hidden="true" />
              {segmentCount === null ? "Analiz bekleniyor" : `${segmentCount} replik`}
              {speakerCount !== null && <span>· {speakerCount} kişi</span>}
            </span>
            <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", DIFFICULTY_STYLES[clip.difficulty])}>
              {clip.difficulty}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/api/clips/${clip.id}/download`}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              title="Videoyu indir"
              aria-label={`${clip.title} videosunu indir`}
            >
              <Download className="size-4" aria-hidden="true" />
            </a>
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
      </div>
    </article>
  );
}
