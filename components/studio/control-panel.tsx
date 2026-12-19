"use client";

import type { ReactNode } from "react";
import { ArrowRight, Headphones, Mic, MicOff, Play, RotateCcw, Square, Volume2, Wand2 } from "lucide-react";
import type { DubLine } from "@/lib/types";
import type { useMicrophone } from "@/hooks/use-microphone";
import { cn } from "@/lib/utils";
import { LevelMeter } from "./level-meter";

export type Phase = "idle" | "countdown" | "recording" | "review" | "playing-original" | "playing-take";

type Mic = ReturnType<typeof useMicrophone>;

const btn =
  "inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40";
const primaryBtn = `${btn} bg-primary text-primary-foreground hover:opacity-90`;
const secondaryBtn = `${btn} border border-border bg-background text-foreground hover:bg-muted`;
const recordBtn = `${btn} bg-record text-record-foreground hover:opacity-90`;

export function ControlPanel({
  line,
  index,
  total,
  phase,
  hasTake,
  allRecorded,
  mic,
  mergeError,
  onListenOriginal,
  onReady,
  onCancelCountdown,
  onStopRecording,
  onStopPlayback,
  onListenTake,
  onNext,
  onMerge,
  finishLabel = "Otomatik Birleştir ve Önizle",
  finishDisabled = false,
}: {
  finishLabel?: string;
  finishDisabled?: boolean;
  line: DubLine;
  index: number;
  total: number;
  phase: Phase;
  hasTake: boolean;
  allRecorded: boolean;
  mic: Mic;
  mergeError: string | null;
  onListenOriginal: () => void;
  onReady: () => void;
  onCancelCountdown: () => void;
  onStopRecording: () => void;
  onStopPlayback: () => void;
  onListenTake: () => void;
  onNext: () => void;
  onMerge: () => void;
}) {
  const micReady = mic.status === "ready";
  const recording = phase === "recording";
  const counting = phase === "countdown";
  const locked = recording || counting;
  const isLast = index === total - 1;

  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start" aria-label="Dublaj kontrolleri">
      <Step n={1} title="Mikrofon" done={micReady}>
        {micReady ? (
          <div className="flex flex-col gap-2">
            <LevelMeter analyser={mic.analyser} variant={recording ? "record" : "primary"} />
            <p className="text-xs text-muted-foreground">Konuş ve barların hareket ettiğini gör.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <button type="button" className={primaryBtn} onClick={mic.request} disabled={mic.status === "requesting"}>
              <Mic className="size-4" aria-hidden="true" />
              {mic.status === "requesting" ? "İzin bekleniyor…" : "Mikrofonu Aç"}
            </button>
            {(mic.status === "denied" || mic.status === "unsupported") && (
              <p role="alert" className="flex gap-2 text-xs leading-relaxed text-record">
                <MicOff className="size-4 shrink-0" aria-hidden="true" />
                {mic.status === "denied"
                  ? "Mikrofon izni alınamadı. Tarayıcı ayarlarından izin ver ya da sayfayı yeni sekmede aç."
                  : "Bu tarayıcı ses kaydını desteklemiyor. Güncel Chrome, Edge, Firefox veya Safari dene."}
              </p>
            )}
          </div>
        )}
      </Step>

      <Step n={2} title="Repliği Dinle" done={hasTake}>
        {phase === "playing-original" ? (
          <button type="button" className={secondaryBtn} onClick={onStopPlayback}>
            <Square className="size-4" aria-hidden="true" />
            Durdur
          </button>
        ) : (
          <button type="button" className={secondaryBtn} onClick={onListenOriginal} disabled={locked}>
            <Volume2 className="size-4" aria-hidden="true" />
            Orijinali Dinle
          </button>
        )}
      </Step>

      <Step n={3} title="Kayıt Al" done={hasTake} highlight={locked}>
        {recording ? (
          <div className="flex flex-col gap-3">
            <p className="inline-flex items-center gap-2 text-sm font-bold text-record" aria-live="polite">
              <span className="size-2.5 rounded-full bg-record animate-rec-pulse" aria-hidden="true" />
              Kayıtta — sahne akarken repliği seslendir
            </p>
            <button type="button" className={recordBtn} onClick={onStopRecording}>
              <Square className="size-4" aria-hidden="true" />
              Kaydı Durdur
            </button>
          </div>
        ) : counting ? (
          <button type="button" className={secondaryBtn} onClick={onCancelCountdown}>
            Vazgeç
          </button>
        ) : (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className={recordBtn}
              onClick={onReady}
              disabled={!micReady || phase === "playing-take"}
            >
              <Mic className="size-4" aria-hidden="true" />
              {hasTake ? "Tekrar Kaydet" : "Hazırım"}
            </button>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {micReady
                ? "3-2-1 geri sayımdan sonra video sessiz oynar ve kayıt otomatik başlar."
                : "Önce mikrofonu aç."}
            </p>
          </div>
        )}
      </Step>

      <Step n={4} title="Kontrol Et" done={false}>
        <div className="grid grid-cols-2 gap-2">
          {phase === "playing-take" ? (
            <button type="button" className={secondaryBtn} onClick={onStopPlayback}>
              <Square className="size-4" aria-hidden="true" />
              Durdur
            </button>
          ) : (
            <button type="button" className={secondaryBtn} onClick={onListenTake} disabled={!hasTake || locked}>
              <Headphones className="size-4" aria-hidden="true" />
              Sesimi Dinle
            </button>
          )}
          <button type="button" className={secondaryBtn} onClick={onReady} disabled={!hasTake || locked || !micReady}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Tekrar Kaydet
          </button>
        </div>
        {allRecorded ? (
          <button type="button" className={primaryBtn} onClick={onMerge} disabled={locked || finishDisabled}>
            <Wand2 className="size-4" aria-hidden="true" />
            {finishLabel}
          </button>
        ) : (
          <button type="button" className={primaryBtn} onClick={onNext} disabled={!hasTake || locked || isLast}>
            {hasTake ? <ArrowRight className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
            Devam Et
          </button>
        )}
        {mergeError && (
          <p role="alert" className="text-xs leading-relaxed text-record">
            {mergeError}
          </p>
        )}
      </Step>
    </aside>
  );
}

function Step({
  n,
  title,
  done,
  highlight,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  highlight?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors",
        highlight ? "border-record" : "border-border",
      )}
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <span
          className={cn(
            "flex size-6 items-center justify-center rounded-full text-xs font-bold tabular-nums",
            done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}
