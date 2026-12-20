"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";
import { Check, Copy, Eye, Loader2, Lock, Play, Search, X } from "lucide-react";
import type { Clip } from "@/lib/types";
import {
  clearToken,
  getToken,
  roomRequest,
  saveToken,
  useRoomState,
  type RemoteTake,
  type RoomState,
} from "@/lib/room-client";
import { useProfile } from "@/lib/profile";
import { CharacterPicker } from "@/components/studio/character-picker";
import { ClipThumb } from "@/components/media/clip-thumb";
import { StudioSession } from "@/components/studio/studio";
import { Avatar } from "@/components/profile/profile-gate";

const inputClass =
  "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const primaryBtn =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40";
const ghostBtn =
  "inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

interface ClipSummary {
  id: string;
  title: string;
  category: string;
  difficulty: string;
  coverUrl: string;
  duration: number;
  videoUrl: string;
  analyzed: boolean;
  verified?: boolean;
  speakerCount: number | null;
}

const jsonFetcher = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("İstek başarısız.");
  return response.json() as Promise<T>;
};

export function RoomView({ code }: { code: string }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    setToken(getToken(code));
  }, [code]);

  const { data: state, error, mutate } = useRoomState(code, token, () => {
    clearToken(code);
    setToken(null);
  });
  const { data: clipData, error: clipError } = useSWR<{ clip: Clip }>(
    state?.clipId && token ? `/api/clips/${state.clipId}` : null,
    jsonFetcher,
    { revalidateOnFocus: false },
  );
  const clip = clipData?.clip;

  if (error?.status === 404) {
    return <Notice title="Oda bulunamadı">Oda kodu hatalı olabilir ya da odanın 24 saatlik süresi dolmuş.</Notice>;
  }
  if (token === undefined || !state) {
    return <div className="mx-auto h-64 w-full max-w-md animate-pulse rounded-xl bg-card" />;
  }

  if (!token) {
    return (
      <JoinForm
        code={code}
        state={state}
        onJoined={(newToken) => {
          saveToken(code, newToken);
          setToken(newToken);
        }}
      />
    );
  }
  if (!state.me) {
    return <div className="mx-auto h-64 w-full max-w-md animate-pulse rounded-xl bg-card" />;
  }

  if (!state.clipId) {
    return <ClipStep code={code} state={state} token={token} onPicked={async () => void (await mutate())} />;
  }
  if (!clip) {
    return clipError ? (
      <Notice title="Klip yüklenemedi">Klip bilgisi alınamadı. Sayfayı yenilemeyi dene.</Notice>
    ) : (
      <div className="mx-auto h-64 w-full max-w-md animate-pulse rounded-xl bg-card" />
    );
  }

  const me = state.members.find((m) => m.me);
  const myCharacters = me?.characters ?? [];

  if (!state.started) {
    return <Lobby code={code} clip={clip} state={state} token={token} onChanged={async () => void (await mutate())} />;
  }

  if (myCharacters.length === 0) {
    return <SpectatorView code={code} clip={clip} state={state} />;
  }

  return (
    <StudioSession
      key={myCharacters.join("|")}
      clip={clip}
      room={{
        code,
        state,
        myCharacters,
        uploadTake: async (lineId, blob) => {
          const form = new FormData();
          form.set("lineId", lineId);
          form.set("audio", blob, "take");
          await roomRequest(`/${code}/take`, token, { form });
          await mutate();
        },
        setReady: async (ready) => {
          await roomRequest(`/${code}/ready`, token, { json: { ready } });
          await mutate();
        },
        requestMerge: async () => {
          await roomRequest(`/${code}/merge`, token, { json: {} });
          await mutate();
        },
        fetchTakes: async () => (await roomRequest<{ takes: RemoteTake[] }>(`/${code}/takes`, token)).takes,
      }}
    />
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
      <h1 className="font-heading text-3xl font-extrabold">{title}</h1>
      <p className="leading-relaxed text-muted-foreground">{children}</p>
      <Link href="/#klipler" className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground">
        Kliplere dön
      </Link>
    </div>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };
  return (
    <button type="button" onClick={copy} className={ghostBtn}>
      {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      {copied ? "Kopyalandı" : "Davet linkini kopyala"}
    </button>
  );
}

function JoinForm({
  code,
  state,
  onJoined,
}: {
  code: string;
  state: RoomState;
  onJoined: (token: string) => void;
}) {
  const profile = useProfile();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      const { token } = await roomRequest<{ token: string }>(`/${code}/join`, null, {
        json: { name: profile.name, password: password || undefined },
      });
      onJoined(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Odaya katılınamadı.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-16">
      <div>
        <h1 className="font-heading text-2xl font-extrabold">Dublaj Odası</h1>
        <p className="text-sm text-muted-foreground">
          Oda {code} · {state.memberCount}/{state.maxMembers} kişi
        </p>
      </div>
      {profile && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
          <Avatar name={profile.name} color={profile.color} className="size-10 text-sm" />
          <p className="text-sm">
            <span className="block text-muted-foreground">Şu adla katılacaksın</span>
            <span className="font-semibold">{profile.name}</span>
          </p>
        </div>
      )}
      {state.started && (
        <p className="text-sm text-record">Bu oda dublaja başladı, artık yeni kişi katılamaz.</p>
      )}
      {state.hasPassword && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-4" aria-hidden="true" /> Oda şifresi
          </span>
          <input type="password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={64} required />
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-record">
          {error}
        </p>
      )}
      <button type="submit" className={primaryBtn} disabled={busy || !profile || state.started}>
        {busy ? "Katılınıyor…" : "Odaya Katıl"}
      </button>
    </form>
  );
}

function MemberList({ state, showReady = false }: { state: RoomState; showReady?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-2 font-heading font-bold">Odadakiler</h2>
      <ul className="flex flex-col gap-1.5 text-sm">
        {state.members.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3">
            <span className="font-semibold">
              {m.name}
              {m.me && " (sen)"}
            </span>
            <span className="text-right text-muted-foreground">
              {m.characters.length ? m.characters.join(", ") : "Rol seçmedi"}
              {showReady && m.characters.length > 0 && (m.ready ? " · hazır" : " · kaydediyor")}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ClipSearch({
  value,
  onChange,
  placeholder = "Klip ara…",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`${inputClass} pl-9`}
      />
    </div>
  );
}

function ClipCard({
  clip,
  onClick,
  disabled,
  busy,
  hint,
}: {
  clip: ClipSummary;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
    >
      <ClipThumb
        coverUrl={clip.coverUrl}
        videoUrl={clip.videoUrl}
        title={clip.title}
        sizes="(min-width: 1024px) 300px, (min-width: 640px) 50vw, 100vw"
        className="aspect-video w-full"
      />
      <span className="flex flex-col gap-0.5 p-3">
        <span className="line-clamp-2 font-semibold">{busy ? "Hazırlanıyor…" : clip.title}</span>
        <span className="text-xs text-muted-foreground">
          {clip.category} · {clip.difficulty} · {hint}
        </span>
      </span>
    </button>
  );
}

function ClipPreviewDialog({ clip, onClose }: { clip: ClipSummary; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={clip.title}
        onClick={(event) => event.stopPropagation()}
        className="flex w-full max-w-2xl flex-col gap-3 rounded-2xl border border-border bg-card p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold">{clip.title}</h2>
            <p className="text-xs text-muted-foreground">
              {clip.category} · {clip.difficulty} ·{" "}
              {clip.analyzed && clip.speakerCount ? `${clip.speakerCount} karakter` : "analiz edilmedi"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <X className="size-4" aria-hidden="true" />
            <span className="sr-only">Kapat</span>
          </button>
        </div>
        <video
          src={clip.videoUrl}
          poster={clip.coverUrl.startsWith("/") ? clip.coverUrl : undefined}
          controls
          autoPlay
          playsInline
          className="aspect-video w-full rounded-lg bg-background object-contain"
        />
      </div>
    </div>
  );
}

function ClipStep({
  code,
  state,
  token,
  onPicked,
}: {
  code: string;
  state: RoomState;
  token: string;
  onPicked: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ClipSummary | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(id);
  }, [query]);

  const { data, isLoading } = useSWR<{ clips: ClipSummary[] }>(`/api/clips?q=${encodeURIComponent(debounced)}`, jsonFetcher, {
    keepPreviousData: true,
    revalidateOnFocus: false,
  });

  const pick = async (clip: ClipSummary) => {
    setBusyId(clip.id);
    setError(null);
    try {
      if (!clip.analyzed || !clip.verified) {
        setStatus("Klip analiz ediliyor, replikler ve karakterler çıkarılıyor…");
        const response = await fetch("/api/diarize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: clip.videoUrl, clipId: clip.id }),
        });
        const result = (await response.json().catch(() => ({}))) as { segmentCount?: number; error?: string };
        if (!response.ok) {
          // Rough captions already exist, so a missing transcription key must not block the room.
          if (!clip.analyzed) throw new Error(result.error ?? "Klip analiz edilemedi.");
        } else if (!result.segmentCount) throw new Error("Bu klipte konuşma algılanamadı.");
      }
      setStatus("Klip odaya ekleniyor…");
      await roomRequest(`/${code}/clip`, token, { json: { clipId: clip.id } });
      await onPicked();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Klip seçilemedi.");
    } finally {
      setBusyId(null);
      setStatus(null);
    }
  };

  const hintFor = (c: ClipSummary) => (c.analyzed ? `${c.speakerCount} karakter` : "seçince analiz edilir");

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold">
            {state.isHost ? "Oda hazır, sıra klipte" : "Oda hazır, kliplere göz at"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Oda <span className="font-mono tracking-widest text-foreground">{code}</span> · {state.memberCount}/{state.maxMembers} kişi
            {state.hasPassword && " · şifreli"}
          </p>
        </div>
        <CopyLinkButton />
      </div>

      <MemberList state={state} />

      {state.isHost ? (
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="font-heading font-bold">Dublajı yapılacak klibi seç</h2>
            <p className="text-sm text-muted-foreground">
              Klibi seçtiğin anda herkesin ekranında karakter rolleri açılır.
            </p>
          </div>
          <ClipSearch value={query} onChange={setQuery} />
          {status && (
            <p role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {status}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-record">
              {error}
            </p>
          )}
          {isLoading && !data && <div className="h-40 animate-pulse rounded-xl bg-card" />}
          {data && data.clips.length === 0 && <p className="text-sm text-muted-foreground">Eşleşen klip yok.</p>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data?.clips.map((c) => (
              <li key={c.id}>
                <ClipCard clip={c} onClick={() => pick(c)} disabled={busyId !== null} busy={busyId === c.id} hint={hintFor(c)} />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-dashed border-border p-4">
            <h2 className="font-heading font-bold">Oda sahibi klibi seçiyor</h2>
            <p className="text-sm text-muted-foreground">
              Bu sırada kliplere göz atabilirsin. Bir klibe tıklayınca izleyebilirsin; oda sahibi klip seçtiğinde rol ekranı
              burada otomatik açılacak.
            </p>
          </div>
          <ClipSearch value={query} onChange={setQuery} placeholder="Kliplerde ara…" />
          {isLoading && !data && <div className="h-40 animate-pulse rounded-xl bg-card" />}
          {data && data.clips.length === 0 && <p className="text-sm text-muted-foreground">Eşleşen klip yok.</p>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data?.clips.map((c) => (
              <li key={c.id}>
                <ClipCard clip={c} onClick={() => setPreview(c)} hint={`${hintFor(c)} · izlemek için tıkla`} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview && <ClipPreviewDialog clip={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}

function SpectatorView({ code, clip, state }: { code: string; clip: Clip; state: RoomState }) {
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <Eye className="size-4" aria-hidden="true" /> İzleyici
          </p>
          <h1 className="font-heading text-2xl font-extrabold">{clip.title}</h1>
          <p className="text-sm text-muted-foreground">
            Oda <span className="font-mono tracking-widest text-foreground">{code}</span> · {state.memberCount}/{state.maxMembers} kişi
          </p>
        </div>
        <CopyLinkButton />
      </div>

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

      <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
        Bu turda bir rol almadığın için kayıt yapmıyorsun. Dublaj sürerken klibi buradan izleyebilirsin.
      </p>

      <MemberList state={state} showReady />
    </section>
  );
}

function Lobby({
  code,
  clip,
  state,
  token,
  onChanged,
}: {
  code: string;
  clip: Clip;
  state: RoomState;
  token: string;
  onChanged: () => Promise<void>;
}) {
  const characters = [...new Set(clip.lines.map((l) => l.character))].sort((a, b) =>
    a.localeCompare(b, "tr", { numeric: true }),
  );
  const me = state.members.find((m) => m.me);
  const confirmed = me?.characters ?? [];
  const [busyRole, setBusyRole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const takenBy: Record<string, string> = {};
  for (const m of state.members) {
    if (m.me) continue;
    for (const c of m.characters) takenBy[c] = m.name;
  }

  const allTaken = characters.every((c) => confirmed.includes(c) || takenBy[c]);
  const busy = busyRole !== null || starting;

  const toggle = async (character: string) => {
    if (busy || takenBy[character]) return;
    const next = confirmed.includes(character)
      ? confirmed.filter((c) => c !== character)
      : [...confirmed, character];
    setBusyRole(character);
    setError(null);
    try {
      await roomRequest(`/${code}/characters`, token, { json: { characters: next } });
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rol seçilemedi.");
      await onChanged();
    } finally {
      setBusyRole(null);
    }
  };

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      await roomRequest(`/${code}/start`, token, { json: {} });
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dublaj başlatılamadı.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold">{clip.title}</h1>
          <p className="text-sm text-muted-foreground">
            Oda <span className="font-mono tracking-widest text-foreground">{code}</span> · {state.memberCount}/{state.maxMembers} kişi
            {state.hasPassword && " · şifreli"}
          </p>
        </div>
        <CopyLinkButton />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <div>
          <h2 className="font-heading text-lg font-bold">Rolünü seç</h2>
          <p className="text-sm text-muted-foreground">
            Bir role tıkla, anında senin olur; tekrar tıklarsan bırakırsın. Klipteki tüm roller dolunca dublaj otomatik
            başlar.
          </p>
        </div>
        <CharacterPicker
          characters={characters}
          selected={confirmed}
          takenBy={takenBy}
          disabled={busy}
          onToggle={(character) => void toggle(character)}
        />
        {allTaken && confirmed.length === 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            Şu an tüm roller dolu. Bir oyuncu rolünü bırakırsa burada görünür.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-record">
            {error}
          </p>
        )}
      </div>

      <MemberList state={state} />

      {state.isHost ? (
        <div className="flex flex-col gap-2">
          <button type="button" className={primaryBtn} onClick={start} disabled={confirmed.length === 0 || busy}>
            <Play className="size-4" aria-hidden="true" />
            {starting ? "Başlatılıyor…" : "Dublajı Başlat"}
          </button>
          <p className="text-center text-sm text-muted-foreground">
            {confirmed.length === 0
              ? allTaken
                ? "Başlamak için bir arkadaşından rolünü bırakmasını isteyip sen de bir rol seçmelisin."
                : "Başlamadan önce sen de bir rol seçmelisin."
              : "Tüm roller dolunca dublaj otomatik başlar. Beklemek istemezsen şimdi de başlatabilirsin."}
          </p>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          Rolünü seçtiğinde tüm roller dolarsa dublaj otomatik başlar; bu ekran kendiliğinden ilerler.
        </p>
      )}
    </section>
  );
}
