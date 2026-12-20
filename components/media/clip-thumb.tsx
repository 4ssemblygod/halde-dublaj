"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const POSTER_TIME = 0.1;

export function ClipThumb({
  coverUrl,
  videoUrl,
  title,
  playing = false,
  onError,
  className,
  sizes = "(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw",
}: {
  coverUrl: string;
  videoUrl: string;
  title: string;
  playing?: boolean;
  onError?: () => void;
  className?: string;
  sizes?: string;
}) {
  const localCover = coverUrl.startsWith("/");
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(localCover);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (visible) return;
    const node = containerRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || failed) return;
    if (playing) {
      video.currentTime = 0;
      video.play().catch(() => {});
    } else {
      video.pause();
      if (video.readyState >= 1) video.currentTime = POSTER_TIME;
    }
  }, [playing, failed, visible]);

  return (
    <div ref={containerRef} className={cn("relative overflow-hidden bg-muted", className)}>
      {localCover ? (
        <Image
          src={coverUrl}
          alt={`${title} kapak görseli`}
          fill
          sizes={sizes}
          className={cn("object-cover transition-opacity", playing ? "opacity-0" : "opacity-100")}
        />
      ) : null}
      {visible && !failed ? (
        <video
          ref={videoRef}
          src={videoUrl}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          tabIndex={-1}
          onLoadedMetadata={(event) => {
            if (!playing) event.currentTarget.currentTime = POSTER_TIME;
          }}
          onError={() => {
            setFailed(true);
            onError?.();
          }}
          className={cn(
            "absolute inset-0 size-full object-cover",
            localCover && !playing ? "opacity-0" : "opacity-100",
          )}
        />
      ) : null}
    </div>
  );
}
