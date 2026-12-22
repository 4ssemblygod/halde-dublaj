"use client";

import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, Wand2 } from "lucide-react";
import { addDub, useClip } from "@/lib/clip-store";
import { downloadClipVideo, mergeDub, pickAudioMime } from "@/lib/merge";
import { ensureBackgroundStems } from "@/lib/background-client";
import { exportClipAudio } from "@/lib/audio-export";
import type { Clip, DubLine } from "@/lib/types";
import { clipCast, createId, speakingCharacters } from "@/lib/utils";
import { useMicrophone } from "@/hooks/use-microphone";
import { VideoStage } from "./video-stage";
import { LineList } from "./line-list";
import { ControlPanel, type Phase } from "./control-panel";
import { MergeResult } from "./merge-result";
import { CharacterPicker } from "./character-picker";
import { SpeakerEditor, nextSpeakerName } from "./speaker-editor";
import { CreateRoomCard } from "@/components/room/create-room-card";
import { WaitPanel } from "@/components/room/wait-panel";
import type { RemoteTake, RoomState } from "@/lib/room-client";

export interface RoomBinding {
  code: string;
  state: RoomState;
  myCharacters: string[];
  uploadTake: (lineId: string, blob: Blob) => Promise<void>;
  setReady: (ready: boolean) => Promise<void>;
  fetchTakes: () => Promise<RemoteTake[]>;
  requestMerge: () => Promise<void>;
}

export interface Take {
  blob: Blob;
  url: string;
  offset: number;
}

export function Studio({ clipId, initialClip }: { clipId: string; initialClip?: Clip }) {
  const clip = useClip(clipId) ?? initialClip;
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
  | { status: "merging"; progress: number; stage: string }
  | { status: "done"; url: string; extension: string; mimeType: string }
  | { status: "error"; message: string };

export function StudioSession({ clip: baseClip, room }: { clip: Clip; room?: RoomBinding }) {
  const [analyzedLines, setAnalyzedLines] = useState<DubLine[] | null>(null);
  const clip = useMemo<Clip>(
    () => (analyzedLines ? { ...baseClip, lines: analyzedLines } : baseClip),
    [baseClip, analyzedLines],
  );
  const canAnalyze = clip.videoUrl.startsWith("https://");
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
  const [analysis, setAnalysis] = useState<{ segmentCount: number; speakerCount: number } | null>(
    clip.segmentCount != null && clip.speakerCount != null
      ? { segmentCount: clip.segmentCount, speakerCount: clip.speakerCount }
      : null,
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const characters = speakingCharacters(clip.lines);
  const cast = clipCast(clip).sort((a, b) => a.localeCompare(b, "tr", { numeric: true }));
  const silentCast = Object.fromEntries(
    cast.filter((character) => !characters.includes(character)).map((character) => [character, "repliği yok"]),
  );
  const [selected, setSelected] = useState<string[]>(characters);
  const [extraSpeakers, setExtraSpeakers] = useState<string[]>([]);
  const speakerOptions = [...new Set([...characters, ...extraSpeakers])].sort((a, b) =>
    a.localeCompare(b, "tr", { numeric: true }),
  );
  const speakerCountLabel = analyzedLines ? speakerOptions.length : analysis?.speakerCount;
  const [uploads, setUploads] = useState<Record<string, "uploading" | "done" | "error">>({});
  const autoMerged = useRef(false);
  const activeCharacters = room ? room.myCharacters : selected;
  const myLines = clip.lines.filter((l) => activeCharacters.includes(l.character));
  const line = myLines[index] ?? myLines[0];
  const allRecorded = myLines.length > 0 && myLines.every((l) => takes[l.id]);
  const uploadsDone = !room || myLines.every((l) => uploads[l.id] === "done");
  const me = room?.state.members.find((m) => m.me);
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
    seekTo(myLines[i].start);
  };

  const toggleCharacter = (character: string) => {
    if (phase === "countdown" || phase === "recording") return;
    stopPlayback();
    setPhase("idle");
    setIndex(0);
    setSelected((prev) =>
      prev.includes(character) ? (prev.length > 1 ? prev.filter((c) => c !== character) : prev) : [...prev, character],
    );
  };

  const reassignLine = (lineId: string, character: string) => {
    if (!analyzedLines) return;
    const nextLines = analyzedLines.map((l) => (l.id === lineId ? { ...l, character } : l));
    const remaining = new Set(nextLines.map((l) => l.character));
    setAnalyzedLines(nextLines);
    setSelected((prev) => {
      const kept = prev.filter((c) => remaining.has(c));
      const next = kept.includes(character) ? kept : [...kept, character];
      return next.length > 0 ? next : [...remaining];
    });
    setIndex(0);
  };

  const addSpeaker = () => setExtraSpeakers((prev) => [...prev, nextSpeakerName(speakerOptions)]);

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
      if (room) {
        setUploads((prev) => ({ ...prev, [lineId]: "uploading" }));
        room
          .uploadTake(lineId, blob)
          .then(() => setUploads((prev) => ({ ...prev, [lineId]: "done" })))
          .catch(() => setUploads((prev) => ({ ...prev, [lineId]: "error" })));
      }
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
      const startTimer = setTimeout(() => startRecording(), 0);
      return () => clearTimeout(startTimer);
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
    const nextIndex = myLines.findIndex((l, i) => i > index && !takes[l.id]);
    const fallback = Math.min(index + 1, myLines.length - 1);
    selectLine(nextIndex === -1 ? fallback : nextIndex);
  };

  const runMerge = async (remote: RemoteTake[] = []) => {
    stopPlayback();
    const audioContext = new AudioContext();
    const report = (progress: number, stage: string) => setMerge({ status: "merging", progress, stage });
    setMerge({ status: "merging", progress: 0, stage: "Hazırlanıyor…" });
    try {
      const own = myLines
        .filter((l) => takes[l.id])
        .map((l) => ({ lineId: l.id, blob: takes[l.id].blob, offset: takes[l.id].offset }));
      const ownIds = new Set(own.map((t) => t.lineId));
      const others = await Promise.all(
        remote
          .filter((t) => !ownIds.has(t.lineId))
          .map(async (t) => {
            const response = await fetch(t.url);
            if (!response.ok) throw new Error("Arkadaşlarının kayıtları indirilemedi.");
            return { lineId: t.lineId, offset: t.offset, blob: await response.blob() };
          }),
      );
      const all = [...own, ...others];
      const lineById = new Map(clip.lines.map((l) => [l.id, l]));
      const videoBlob = await downloadClipVideo(clip.videoUrl, (ratio) => report(ratio * 0.08, "Video indiriliyor…"));

      // Hazır ayrılmış arka planı olan klipler onu kullanır; diğerlerinde konuşma ayrıştırma servise bırakılır.
      let backgroundStems: string[] | undefined;
      if (clip.backgroundUrl) {
        backgroundStems = [clip.backgroundUrl];
      } else {
        report(0.08, "Arka plan sesi ayrıştırılıyor…");
        const audio = await exportClipAudio(videoBlob, audioContext);
        backgroundStems = (await ensureBackgroundStems(clip.id, audio, (stage) => report(0.08, stage))) ?? undefined;
      }

      const output = await mergeDub({
        videoUrl: clip.videoUrl,
        videoBlob,
        backgroundStems,
        audioContext,
        watermark: "Halde Dublaj",
        lines: clip.lines,
        takes: all.map((t) => {
          const line = lineById.get(t.lineId);
          return { blob: t.blob, offset: t.offset, maxDuration: line ? Math.max(0.2, line.end - t.offset) : undefined };
        }),
        onProgress: (progress) => report(0.1 + progress * 0.85, "Sesler videoyla birleştiriliyor…"),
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

  const roomMerge = useEffectEvent(async () => {
    if (!room) return;
    try {
      await runMerge(await room.fetchTakes());
    } catch (error) {
      setMerge({ status: "error", message: error instanceof Error ? error.message : "Birleştirme başarısız." });
    }
  });

  const hostMerged = Boolean(room?.state.merged);
  useEffect(() => {
    if (!hostMerged) {
      autoMerged.current = false;
      return;
    }
    if (!me?.ready || merge.status !== "idle" || autoMerged.current) return;
    autoMerged.current = true;
    roomMerge();
  }, [hostMerged, me?.ready, merge.status]);

  const hostMerge = async () => {
    if (!room) return;
    try {
      if (room.state.merged) {
        autoMerged.current = true;
        setMerge({ status: "idle" });
        await runMerge(await room.fetchTakes());
      } else {
        await room.requestMerge();
      }
    } catch (error) {
      setMerge({ status: "error", message: error instanceof Error ? error.message : "Birleştirme başlatılamadı." });
    }
  };

  const markReady = async (ready = true) => {
    if (!room) return;
    try {
      await room.setReady(ready);
      if (!ready) setMerge({ status: "idle" });
    } catch (error) {
      setMerge({ status: "error", message: error instanceof Error ? error.message : "İşlem başarısız." });
    }
  };

  const finish = room ? () => markReady(true) : () => runMerge();

  const analyzeClip = async () => {
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const response = await fetch("/api/diarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: clip.videoUrl, clipId: clip.id }),
      });
      const result = (await response.json()) as {
        lines?: DubLine[];
        segmentCount?: number;
        speakerCount?: number;
        error?: string;
      };
      if (!response.ok || typeof result.segmentCount !== "number" || typeof result.speakerCount !== "number") {
        throw new Error(result.error ?? "Klip analiz edilemedi.");
      }
      const lines = result.lines ?? [];
      if (lines.length === 0) throw new Error("Bu klipte konuşma algılanamadı.");
      setAnalysis({ segmentCount: lines.length, speakerCount: result.speakerCount });
      setSelected([...new Set(lines.map((l) => l.character))]);
      setExtraSpeakers([]);
      setIndex(0);
      setAnalyzedLines(lines);
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : "Klip analiz edilemedi.");
    } finally {
      setAnalyzing(false);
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
    setUploads({});
    autoMerged.current = true;
    room?.setReady(false).catch(() => {});
  };

  if (clip.lines.length === 0) {
    return (
      <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8 sm:px-6">
        <h1 className="font-heading text-2xl font-extrabold">{clip.title}</h1>
        <p className="text-sm text-muted-foreground">
          {analysis ? `${analysis.segmentCount} replik · ${analysis.speakerCount} kişi` : "Analiz bekleniyor"}
        </p>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <video
            src={clip.videoUrl}
            poster={clip.coverUrl.startsWith("/") ? clip.coverUrl : undefined}
            controls
            playsInline
            preload="metadata"
            className="aspect-video w-full bg-background object-contain"
          />
        </div>
        <p className="leading-relaxed text-muted-foreground">
          Bu klibin replikleri henüz hazırlanmamış. Aşağıdaki butonla ses sunucuda çözümlenir; replikler ve konuşan
          kişiler otomatik çıkarılır, ardından seslendirmeye başlayabilirsin.
        </p>
        {canAnalyze && (
          <button
            type="button"
            onClick={() => analyzeClip()}
            disabled={analyzing}
            className="inline-flex h-11 items-center justify-center self-start rounded-lg bg-primary px-5 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {analyzing ? "Analiz ediliyor…" : "Replik ve kişi sayısını analiz et"}
          </button>
        )}
        {analysisError && <p role="alert" className="text-sm text-record">{analysisError}</p>}
        <a href={clip.videoUrl} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-4">
          Kaynak videoyu aç
        </a>
      </section>
    );
  }

  if (!line) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-10">
        <div>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight">{clip.title}</h1>
          <p className="text-sm text-muted-foreground">
            {clip.category} · {clip.lines.length} replik · {speakerCountLabel} kişi · {clip.difficulty}
          </p>
        </div>
        {room && me?.ready ? (
          <WaitPanel
            members={room.state.members}
            isHost={room.state.isHost}
            merging={merge.status === "merging"}
            error={merge.status === "error" ? merge.message : null}
            onEdit={() => markReady(false)}
            onMerge={hostMerge}
          />
        ) : (
          <section className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-5">
            <h2 className="font-heading text-lg font-bold">Bu rolde replik yok</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {activeCharacters.join(", ")} için bu klipte okunacak replik bulunmuyor. Kaydı arkadaşların tamamlıyor;
              sen hazır olduğunda dublaj birleşir.
            </p>
            {room && (
              <button
                type="button"
                onClick={finish}
                disabled={merge.status === "merging"}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Wand2 className="size-4" aria-hidden="true" />
                Bitirdim, Hazırım
              </button>
            )}
          </section>
        )}
      </div>
    );
  }

  if (merge.status === "done") {
    return <MergeResult clip={clip} url={merge.url} extension={merge.extension} onRestart={restart} />;
  }

  const busy = phase === "countdown" || phase === "recording" || merge.status === "merging";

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
              {clip.category} · {analysis ? `${analysis.segmentCount} replik · ${speakerCountLabel} kişi` : `${clip.lines.length} replik`} · {clip.difficulty}
            </p>
            {canAnalyze && !analyzedLines && clip.lines.length === 0 && (
              <div className="mt-2 flex flex-col items-start gap-1">
                <button
                  type="button"
                  onClick={() => analyzeClip()}
                  disabled={analyzing}
                  className="text-sm font-semibold text-primary underline underline-offset-4 disabled:opacity-50"
                >
                  {analyzing ? "Analiz ediliyor…" : "Replik ve kişi sayısını analiz et"}
                </button>
                {analysisError && <p role="alert" className="text-xs text-record">{analysisError}</p>}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`/api/clips/${clip.id}/download`}
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            title="Videoyu indir"
          >
            <Download className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Videoyu İndir</span>
            <span className="sr-only sm:hidden">{clip.title} videosunu indir</span>
          </a>
          <button
            type="button"
            onClick={finish}
            disabled={!allRecorded || busy || !uploadsDone || Boolean(room && me?.ready)}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Wand2 className="size-4" aria-hidden="true" />
            {room ? "Bitirdim, Hazırım" : "Otomatik Birleştir ve Önizle"}
          </button>
        </div>
      </div>

      {room && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <span>
            Oda <b className="font-mono tracking-widest">{room.code}</b> · Karakterlerin:{" "}
            <b>{room.myCharacters.join(", ")}</b>
          </span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <VideoStage
            videoRef={videoRef}
            clip={{ ...clip, lines: myLines }}
            line={line}
            index={myLines.indexOf(line)}
            phase={phase}
            count={count}
            merging={merge.status === "merging" ? merge.progress : null}
            mergingStage={merge.status === "merging" ? merge.stage : null}
          />
          {!room && cast.length > 1 && (
            <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
              <div>
                <h2 className="font-heading font-bold">Hangi karakterleri seslendireceksin?</h2>
                <p className="text-sm text-muted-foreground">
                  Orijinal karakter sesleri kaldırılır; seçmediğin karakterlerin replikleri sessiz kalır, yalnızca
                  arka plan sesi duyulur.
                </p>
              </div>
              <CharacterPicker
                characters={cast}
                selected={selected}
                takenBy={silentCast}
                disabled={busy}
                onToggle={toggleCharacter}
              />
            </section>
          )}
          {!room && analyzedLines && (
            <SpeakerEditor
              lines={clip.lines}
              speakers={speakerOptions}
              disabled={busy || Object.keys(takes).length > 0}
              onReassign={reassignLine}
              onAddSpeaker={addSpeaker}
            />
          )}
          {!room && clip.origin !== "kullanici" && <CreateRoomCard clipId={clip.id} />}
          <LineList
            lines={myLines}
            activeIndex={index}
            recorded={takes}
            disabled={busy}
            onSelect={selectLine}
          />
        </div>

        {room && me?.ready ? (
          <WaitPanel
            members={room.state.members}
            isHost={room.state.isHost}
            merging={merge.status === "merging"}
            error={merge.status === "error" ? merge.message : null}
            onEdit={() => markReady(false)}
            onMerge={hostMerge}
          />
        ) : (
        <ControlPanel
          finishLabel={room ? (uploadsDone ? "Bitirdim, Hazırım" : "Kayıtlar yükleniyor…") : undefined}
          finishDisabled={!uploadsDone}
          index={myLines.indexOf(line)}
          total={myLines.length}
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
          onMerge={finish}
        />
        )}
      </div>
    </div>
  );
}
