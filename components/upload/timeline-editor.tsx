"use client";

import { useEffect, useRef, useState } from "react";
import { Play, Plus, Square, Trash2 } from "lucide-react";
import type { DubLine } from "@/lib/types";
import { cn, createId, formatTimePrecise } from "@/lib/utils";

export function validateLines(lines: DubLine[], duration: number) {
  const errors: Record<string, string> = {};
  const sorted = [...lines].sort((a, b) => a.start - b.start);
  sorted.forEach((line, i) => {
    if (!line.text.trim()) errors[line.id] = "Replik metni boş olamaz.";
    else if (line.text.length > 160) errors[line.id] = "Replik en fazla 160 karakter olabilir.";
    else if (!(line.start >= 0 && line.end <= duration + 0.01)) errors[line.id] = "Zamanlar video süresi içinde olmalı.";
    else if (line.end - line.start < 0.3) errors[line.id] = "Bitiş, başlangıçtan en az 0.3 sn sonra olmalı.";
    else if (i > 0 && line.start < sorted[i - 1].end) errors[line.id] = "Bir önceki replikle çakışıyor.";
  });
  return errors;
}

const round = (n: number) => Math.round(n * 10) / 10;
const fieldClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function TimelineEditor({
  videoUrl,
  duration,
  lines,
  onChange,
  errors,
}: {
  videoUrl: string;
  duration: number;
  lines: DubLine[];
  onChange: (lines: DubLine[]) => void;
  errors: Record<string, string>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const stopAtRef = useRef<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v) {
        if (playheadRef.current) playheadRef.current.style.left = `${(v.currentTime / duration) * 100}%`;
        if (stopAtRef.current !== null && v.currentTime >= stopAtRef.current) {
          v.pause();
          stopAtRef.current = null;
          setPreviewing(null);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [duration]);

  const now = () => round(videoRef.current?.currentTime ?? 0);
  const update = (id: string, patch: Partial<DubLine>) =>
    onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const addLine = () => {
    const start = now();
    const line: DubLine = {
      id: createId("r"),
      start,
      end: round(Math.min(duration, start + 2)),
      character: lines.at(-1)?.character ?? "",
      text: "",
    };
    onChange([...lines, line].sort((a, b) => a.start - b.start));
    setSelected(line.id);
  };

  const previewLine = (line: DubLine) => {
    const v = videoRef.current;
    if (!v) return;
    if (previewing === line.id) {
      v.pause();
      stopAtRef.current = null;
      setPreviewing(null);
      return;
    }
    v.currentTime = line.start;
    stopAtRef.current = line.end;
    setPreviewing(line.id);
    setSelected(line.id);
    v.play().catch(() => setPreviewing(null));
  };

  const seekFromTimeline = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = ((e.clientX - rect.left) / rect.width) * duration;
    if (videoRef.current) videoRef.current.currentTime = Math.max(0, Math.min(duration, t));
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <video ref={videoRef} src={videoUrl} controls playsInline className="aspect-video w-full bg-background">
          <track kind="captions" />
        </video>
        <div className="flex flex-col gap-2 p-4">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Zaman çizelgesi"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={0}
            onClick={seekFromTimeline}
            onKeyDown={(e) => {
              const v = videoRef.current;
              if (!v) return;
              if (e.key === "ArrowRight") v.currentTime = Math.min(duration, v.currentTime + 0.5);
              if (e.key === "ArrowLeft") v.currentTime = Math.max(0, v.currentTime - 0.5);
            }}
            className="relative h-12 cursor-pointer rounded-md bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            {lines.map((line) => (
              <button
                key={line.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected(line.id);
                  if (videoRef.current) videoRef.current.currentTime = line.start;
                }}
                title={line.text || "Boş replik"}
                className={cn(
                  "absolute inset-y-1 overflow-hidden rounded px-1.5 text-left text-[11px] leading-10 font-semibold whitespace-nowrap",
                  errors[line.id]
                    ? "bg-record text-record-foreground"
                    : selected === line.id
                      ? "bg-primary text-primary-foreground ring-2 ring-foreground"
                      : "bg-primary/70 text-primary-foreground",
                )}
                style={{
                  left: `${(line.start / duration) * 100}%`,
                  width: `${Math.max(0.5, ((line.end - line.start) / duration) * 100)}%`,
                }}
              >
                {line.character || "?"}
              </button>
            ))}
            <div ref={playheadRef} className="pointer-events-none absolute inset-y-0 w-0.5 bg-foreground" aria-hidden="true" />
          </div>
          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>00:00.0</span>
            <span>{formatTimePrecise(duration)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Videoyu repliğin başladığı ana getir, sonra “Replik Ekle”ye bas.
        </p>
        <button
          type="button"
          onClick={addLine}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          <Plus className="size-4" aria-hidden="true" />
          Replik Ekle
        </button>
      </div>

      {lines.length > 0 && (
        <ol className="flex flex-col gap-3">
          {lines.map((line, i) => (
            <li
              key={line.id}
              onFocusCapture={() => setSelected(line.id)}
              className={cn(
                "flex flex-col gap-3 rounded-xl border bg-card p-4",
                errors[line.id] ? "border-record" : selected === line.id ? "border-primary" : "border-border",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold tabular-nums">Replik {i + 1}</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => previewLine(line)}
                    className="flex size-8 items-center justify-center rounded-md hover:bg-muted"
                  >
                    {previewing === line.id ? <Square className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
                    <span className="sr-only">{previewing === line.id ? "Durdur" : "Bu aralığı oynat"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(lines.filter((l) => l.id !== line.id))}
                    className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-record"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span className="sr-only">Repliği sil</span>
                  </button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                  Karakter
                  <input
                    className={fieldClass}
                    value={line.character}
                    maxLength={30}
                    placeholder="Örn. Tom"
                    onChange={(e) => update(line.id, { character: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                  Replik metni
                  <input
                    className={fieldClass}
                    value={line.text}
                    maxLength={160}
                    placeholder="Karakterin söylediği cümle"
                    onChange={(e) => update(line.id, { text: e.target.value })}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(["start", "end"] as const).map((key) => (
                  <div key={key} className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                    <label htmlFor={`${line.id}-${key}`}>{key === "start" ? "Başlangıç (sn)" : "Bitiş (sn)"}</label>
                    <div className="flex gap-2">
                      <input
                        id={`${line.id}-${key}`}
                        type="number"
                        step={0.1}
                        min={0}
                        max={round(duration)}
                        className={fieldClass}
                        value={line[key]}
                        onChange={(e) => update(line.id, { [key]: round(Number(e.target.value)) })}
                      />
                      <button
                        type="button"
                        onClick={() => update(line.id, { [key]: now() })}
                        className="h-9 shrink-0 rounded-md border border-border px-2 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        Şimdi
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {errors[line.id] && (
                <p role="alert" className="text-xs text-record">
                  {errors[line.id]}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
