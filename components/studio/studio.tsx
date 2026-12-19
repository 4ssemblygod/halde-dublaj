"use client";

import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ArrowLeft, AudioLines, Loader2, Wand2 } from "lucide-react";
import { addDub, updateUserClip, useClipLookup } from "@/lib/clip-store";
import { analyzeSpeech } from "@/lib/diarize/client";
import { ALL_SPEAKERS, linesFromDiarization, speakerOf, speakerPositions, summarizeSpeakers } from "@/lib/speakers";
import { validateLines } from "@/components/upload/timeline-editor";
import { mergeDub, pickAudioMime } from "@/lib/merge";
import type { Clip, DubLine } from "@/lib/types";
import { createId } from "@/lib/utils";
import { useMicrophone } from "@/hooks/use-microphone";
import { VideoStage } from "./video-stage";
import { LineList } from "./line-list";
import { ControlPanel, type Phase } from "./control-panel";
import { MergeResult } from "./merge-result";

export interface Take {
  blob: Blob;
  url: string;
  offset: number;
}

export function Studio({ clipId }: { clipId: string }) {
  const { clip, loading } = useClipLookup(clipId);
  if (!clip && loading) {
    return (
      <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_380px]">
        <div className="aspect-video animate-pulse rounded-xl bg-card" />
        <div className="h-96 animate-pulse rounded-xl bg-card" />
      </div>
    );
  }
  if (!clip) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
        <h1 className="font-heading text-3xl font-extrabold">Klip bulunamadı</h1>
        <p className="leading-relaxed text-muted-foreground">
          Yüklediğin klipler yalnızca bu tarayıcı oturumunda tutulur. Sayfa yenilendiyse klibi yeniden
          yükleyebilirsin.
        </p>
        <div className="flex gap-3">
          <Link href="/#klipler" className="rounded-lg border border-border bg-card px-4 py-2 font-semibold">
            Kliplere dön
          </Link>
          <Link href="/yukle" className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground">
            Klip Yükle
          </Link>
        </div>
      </div>
    );
  }
  return <StudioSession key={clip.id} clip={clip} />;
}

type MergeState =
  | { status: "idle" }
  | { status: "merging"; progress: number }
  | { status: "done"; url: string; extension: string; mimeType: string }
  | { status: "error"; message: string };

function StudioSession({ clip }: { clip: Clip }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const backgroundRef = useRef<HTMLAudioElement | null>(null);
  const stopAtRef = useRef<{ end: number; onEnd?: () => void } | null>(null);
  const rafRef = useRef(0);

  const mic = useMicrophone();
  const [index, setIndex] = useState(0);
  const [takes, setTakes] = useState<Record<string, Take>>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [count, setCount] = useState(3);
  const [merge, setMerge] = useState<MergeState>({ status: "idle" });
  const [lines, setLines] = useState<DubLine[]>(() => [...clip.lines].sort((a, b) => a.start - b.start));
  const [speakerFilter, setSpeakerFilter] = useState(ALL_SPEAKERS);
  const [detecting, setDetecting] = useState(false);
  const [detectMessage, setDetectMessage] = useState<string | null>(null);

  const speakers = useMemo(() => summarizeSpeakers(lines), [lines]);
  const positions = useMemo(() => speakerPositions(lines), [lines]);
  const clipDuration = clip.duration || Number.POSITIVE_INFINITY;
  const lineErrors = useMemo(() => validateLines(lines, clipDuration), [lines, clipDuration]);
  const activeSpeaker = speakers.some((s) => s.label === speakerFilter) ? speakerFilter : ALL_SPEAKERS;
  const matchesSpeaker = (l: DubLine) => activeSpeaker === ALL_SPEAKERS || speakerOf(l) === activeSpeaker;

  const line = lines[index] ?? lines[0];
  const allRecorded = lines.length > 0 && lines.every((l) => takes[l.id]);
  const hasLineErrors = Object.keys(lineErrors).length > 0;
  const takesRef = useRef(takes);
  useEffect(() => {
    takesRef.current = takes;
  }, [takes]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      Object.values(takesRef.current).forEach((t) => URL.revokeObjectURL(t.url));
    };
  }, []);

  const stopPlayback = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    stopAtRef.current = null;
    videoRef.current?.pause();
    audioRef.current?.pause();
    backgroundRef.current?.pause();
  }, []);

  const playSegment = useCallback(
    async (start: number, end: number, muted: boolean, onEnd?: () => void) => {
      const v = videoRef.current;
      if (!v) return;
      cancelAnimationFrame(rafRef.current);
      v.pause();
      v.muted = muted;
      if (Math.abs(v.currentTime - start) > 0.02) {
        await new Promise<void>((resolve) => {
          v.addEventListener("seeked", () => resolve(), { once: true });
          v.currentTime = start;
        });
      }
      stopAtRef.current = { end: Math.min(end, v.duration || end), onEnd };
      await v.play().catch(() => {});
      const tick = () => {
        const target = stopAtRef.current;
        if (!target) return;
        if (v.currentTime >= target.end || v.ended) {
          v.pause();
          stopAtRef.current = null;
          target.onEnd?.();
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [],
  );

  const seekTo = useCallback((time: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = time;
  }, []);

  const selectLine = (i: number) => {
    if (phase === "countdown" || phase === "recording") return;
    stopPlayback();
    setPhase("idle");
    setIndex(i);
    if (lines[i]) seekTo(lines[i].start);
  };

  const persistLines = (next: DubLine[]) => {
    if (clip.origin === "kullanici") updateUserClip(clip.id, { lines: next });
  };

  const editLine = (id: string, patch: Partial<DubLine>) => {
    const activeId = line?.id;
    const next = lines.map((l) => (l.id === id ? { ...l, ...patch } : l)).sort((a, b) => a.start - b.start);
    setLines(next);
    persistLines(next);
    if ("start" in patch || "end" in patch) {
      setTakes((prev) => {
        if (!prev[id]) return prev;
        URL.revokeObjectURL(prev[id].url);
        const rest = { ...prev };
        delete rest[id];
        return rest;
      });
    }
    const nextIndex = next.findIndex((l) => l.id === activeId);
    if (nextIndex >= 0) setIndex(nextIndex);
  };

  const changeSpeaker = (speaker: string) => {
    setSpeakerFilter(speaker);
    if (speaker === ALL_SPEAKERS || (line && speakerOf(line) === speaker)) return;
    const first = lines.findIndex((l) => speakerOf(l) === speaker);
    if (first >= 0) selectLine(first);
  };

  const detectLines = async () => {
    stopPlayback();
    setPhase("idle");
    setDetecting(true);
    setDetectMessage("Ses kanalı analiz ediliyor…");
    try {
      const result = await analyzeSpeech(clip.videoUrl);
      if (result.segments.length === 0) {
        setDetectMessage("Klipte konuşma algılanamadı.");
        return;
      }
      const next = linesFromDiarization(result);
      setTakes((prev) => {
        Object.values(prev).forEach((t) => URL.revokeObjectURL(t.url));
        return {};
      });
      setLines(next);
      persistLines(next);
      setSpeakerFilter(ALL_SPEAKERS);
      setIndex(0);
      seekTo(next[0].start);
      setDetectMessage(
        `${result.speakers.length} konuşmacı, ${result.segments.length} replik algılandı${
          result.provider === "yerel" ? " (yerel analiz — metinleri düzenleyerek ekle)." : "."
        }`,
      );
    } catch (error) {
      setDetectMessage(error instanceof Error ? error.message : "Ses analizi başarısız oldu.");
    } finally {
      setDetecting(false);
    }
  };

  const listenOriginal = () => {
    stopPlayback();
    setPhase("playing-original");
    playSegment(line.start, line.end + 0.2, false, () => setPhase("idle"));
  };

  const listenTake = () => {
    const take = takes[line.id];
    if (!take) return;
    stopPlayback();
    setPhase("playing-take");
    const audio = new Audio(take.url);
    audioRef.current = audio;
    audio.onended = () => {
      videoRef.current?.pause();
      stopAtRef.current = null;
      setPhase("idle");
    };
    const background = clip.backgroundUrl ? new Audio(clip.backgroundUrl) : null;
    backgroundRef.current = background;
    if (background) background.currentTime = take.offset;
    audio.addEventListener("ended", () => background?.pause(), { once: true });
    playSegment(take.offset, clip.duration, true).then(() => {
      background?.play().catch(() => {});
      audio.play().catch(() => setPhase("idle"));
    });
  };

  const beginCountdown = async () => {
    if (!mic.stream) return;
    stopPlayback();
    seekTo(line.start);
    setCount(3);
    setPhase("countdown");
  };

  const startRecording = useEffectEvent(() => {
    const stream = mic.stream;
    if (!stream) {
      setPhase("idle");
      return;
    }
    const mimeType = pickAudioMime();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const lineId = line.id;
    const offset = line.start;
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      const url = URL.createObjectURL(blob);
      setTakes((prev) => {
        if (prev[lineId]) URL.revokeObjectURL(prev[lineId].url);
        return { ...prev, [lineId]: { blob, url, offset } };
      });
      setPhase("review");
    };
    recorderRef.current = recorder;
    recorder.start();
    setPhase("recording");
    playSegment(line.start, line.end + 0.35, true, () => {
      if (recorder.state === "recording") recorder.stop();
    });
  });

  useEffect(() => {
    if (phase !== "countdown") return;
    if (count === 0) {
      startRecording();
      return;
    }
    const t = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, count]);

  const stopRecording = () => {
    stopPlayback();
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const cancelCountdown = () => setPhase("idle");

  const goNext = () => {
    const nextIndex = lines.findIndex((l, i) => i > index && !takes[l.id] && matchesSpeaker(l));
    const after = lines.findIndex((l, i) => i > index && matchesSpeaker(l));
    const fallback = after >= 0 ? after : index;
    selectLine(nextIndex === -1 ? fallback : nextIndex);
  };

  const runMerge = async () => {
    stopPlayback();
    const audioContext = new AudioContext();
    setMerge({ status: "merging", progress: 0 });
    try {
      const output = await mergeDub({
        videoUrl: clip.videoUrl,
        backgroundUrl: clip.backgroundUrl,
        audioContext,
        watermark: "Halde Dublaj",
        takes: lines.map((l) => ({ blob: takes[l.id].blob, offset: takes[l.id].offset })),
        onProgress: (progress) => setMerge({ status: "merging", progress }),
      });
      const url = URL.createObjectURL(output.blob);
      addDub({
        id: createId("dub"),
        clipId: clip.id,
        clipTitle: clip.title,
        coverUrl: clip.coverUrl,
        url,
        mimeType: output.mimeType,
        extension: output.extension,
        createdAt: Date.now(),
      });
      setMerge({ status: "done", url, extension: output.extension, mimeType: output.mimeType });
    } catch (error) {
      setMerge({
        status: "error",
        message: error instanceof Error ? error.message : "Birleştirme sırasında bir hata oluştu.",
      });
    } finally {
      audioContext.close().catch(() => {});
    }
  };

  const restart = () => {
    setTakes((prev) => {
      Object.values(prev).forEach((t) => URL.revokeObjectURL(t.url));
      return {};
    });
    setMerge({ status: "idle" });
    setPhase("idle");
    setIndex(0);
  };

  if (merge.status === "done") {
    return <MergeResult clip={clip} url={merge.url} extension={merge.extension} onRestart={restart} />;
  }

  const busy = phase === "countdown" || phase === "recording" || merge.status === "merging";
  const listProps = {
    lines,
    activeIndex: index,
    recorded: takes,
    disabled: busy,
    onSelect: selectLine,
    speakers,
    speakerFilter: activeSpeaker,
    onSpeakerChange: changeSpeaker,
    positions,
    errors: lineErrors,
    duration: clipDuration,
    onEdit: editLine,
    onDetect: detectLines,
    detecting,
    detectMessage,
  };

  if (!line) {
    return (
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex items-center gap-3">
          <Link
            href="/#klipler"
            className="flex size-10 items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="sr-only">Kliplere dön</span>
          </Link>
          <div>
            <h1 className="font-heading text-2xl font-extrabold tracking-tight">{clip.title}</h1>
            <p className="text-sm text-muted-foreground">{clip.category} · henüz replik yok</p>
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <video
              ref={videoRef}
              src={clip.videoUrl}
              poster={clip.coverUrl}
              controls
              playsInline
              crossOrigin="anonymous"
              className="aspect-video w-full bg-background"
            />
          </div>
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
            <h2 className="font-heading text-lg font-bold">Replikleri otomatik çıkar</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Klibin ses kanalı analiz edilir; her konuşmacının replikleri sırası, başlangıç–bitiş saniyesi ve
              metniyle birlikte listelenir.
            </p>
            <button
              type="button"
              onClick={detectLines}
              disabled={detecting}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {detecting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <AudioLines className="size-4" aria-hidden="true" />
              )}
              {detecting ? "Algılanıyor…" : "Replikleri algıla"}
            </button>
            {detectMessage && (
              <p role="status" className="text-sm text-muted-foreground">
                {detectMessage}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/#klipler"
            className="flex size-10 items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="sr-only">Kliplere dön</span>
          </Link>
          <div>
            <h1 className="font-heading text-2xl font-extrabold tracking-tight">{clip.title}</h1>
            <p className="text-sm text-muted-foreground">
              {clip.category} · {lines.length} replik · {speakers.length} konuşmacı · {clip.difficulty}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={runMerge}
          disabled={!allRecorded || hasLineErrors || busy}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Wand2 className="size-4" aria-hidden="true" />
          Otomatik Birleştir ve Önizle
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <VideoStage
            videoRef={videoRef}
            clip={clip}
            line={line}
            index={index}
            total={lines.length}
            phase={phase}
            count={count}
            merging={merge.status === "merging" ? merge.progress : null}
          />
          <LineList {...listProps} />
        </div>

        <ControlPanel
          line={line}
          index={index}
          total={lines.length}
          phase={phase}
          hasTake={Boolean(takes[line.id])}
          allRecorded={allRecorded}
          mic={mic}
          mergeError={merge.status === "error" ? merge.message : null}
          onListenOriginal={listenOriginal}
          onReady={beginCountdown}
          onCancelCountdown={cancelCountdown}
          onStopRecording={stopRecording}
          onStopPlayback={() => {
            stopPlayback();
            setPhase(takes[line.id] ? "review" : "idle");
          }}
          onListenTake={listenTake}
          onNext={goNext}
          onMerge={runMerge}
        />
      </div>
    </div>
  );
}
