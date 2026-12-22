"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { Clip, DubLine } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";
import type { Phase } from "./control-panel";

export function VideoStage({
  videoRef,
  clip,
  line,
  index,
  phase,
  count,
  merging,
  mergingStage,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  clip: Clip;
  line: DubLine;
  index: number;
  phase: Phase;
  count: number;
  merging: number | null;
  mergingStage?: string | null;
}) {
  const timelineRef = useRef<HTMLDivElement>(null);
  const lineFillRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const [mediaError, setMediaError] = useState(false);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v) {
        const t = v.currentTime;
        const duration = v.duration || clip.duration;
        if (timelineRef.current) timelineRef.current.style.width = `${(t / duration) * 100}%`;
        if (lineFillRef.current) {
          const p = Math.min(1, Math.max(0, (t - line.start) / (line.end - line.start)));
          lineFillRef.current.style.width = `${p * 100}%`;
        }
        if (timeRef.current) timeRef.current.textContent = `${formatTime(t)} / ${formatTime(duration)}`;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [videoRef, line, clip.duration]);

  const recording = phase === "recording";

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-card transition-colors",
        recording ? "border-record" : "border-border",
      )}
    >
      <div className="relative aspect-video bg-background">
        <video
          ref={videoRef}
          src={clip.videoUrl}
          poster={clip.coverUrl.startsWith("/") ? clip.coverUrl : undefined}
          onError={() => setMediaError(true)}
          playsInline
          preload="auto"
          className="size-full object-contain"
          onLoadedMetadata={(e) => {
            e.currentTarget.currentTime = line.start;
          }}
        />
        {mediaError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background p-4 text-center">
            {clip.coverUrl.startsWith("/") && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={clip.coverUrl} alt={`${clip.title} kapak görseli`} className="absolute inset-0 size-full object-contain opacity-50" />
            )}
            <p role="alert" className="z-10 rounded-md bg-background/90 px-4 py-2 text-sm font-semibold">
              Video oynatılamadı. <a href={clip.videoUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">Kaynağı aç</a>
            </p>
          </div>
        )}

        {recording && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-md bg-record px-2.5 py-1 text-xs font-bold tracking-wider text-record-foreground">
            <span className="size-2 rounded-full bg-record-foreground animate-rec-pulse" aria-hidden="true" />
            KAYITTA
          </span>
        )}
        <span className="absolute top-3 right-3 rounded-md bg-background/85 px-2 py-1 text-xs font-medium tabular-nums">
          Replik {index + 1} / {clip.lines.length}
        </span>

        {phase === "countdown" && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/60" aria-live="assertive">
            {count > 0 ? (
              <span key={count} className="font-heading text-8xl font-extrabold tabular-nums animate-count-pop sm:text-9xl">
                {count}
              </span>
            ) : (
              <span className="font-heading text-5xl font-extrabold text-record">Başla!</span>
            )}
          </div>
        )}

        {merging !== null && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-background/80 p-6 text-center">
            <p className="font-heading text-2xl font-bold">{mergingStage ?? "Sesler videoyla birleştiriliyor…"}</p>
            <div className="h-2 w-full max-w-sm overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${merging * 100}%` }} />
            </div>
            <p className="text-sm text-muted-foreground tabular-nums">%{Math.round(merging * 100)} — sekmeyi açık tut</p>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 h-1 bg-background/50">
          <div ref={timelineRef} className="h-full bg-foreground/70" />
        </div>
      </div>

      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{line.character}</span>
          <span ref={timeRef} className="tabular-nums" />
        </div>
        <p
          className={cn(
            "font-heading text-2xl leading-snug font-bold text-balance sm:text-3xl",
            recording ? "text-foreground" : "text-foreground/90",
          )}
        >
          “{line.text}”
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div ref={lineFillRef} className={cn("h-full rounded-full", recording ? "bg-record" : "bg-primary")} />
        </div>
      </div>
    </div>
  );
}
