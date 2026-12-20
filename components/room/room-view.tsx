"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";
import { Check, Copy, Loader2, Lock, Play, Search } from "lucide-react";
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

  const { data: state, error, mutate } = useRoomState(code, token);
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

  if (!token || !state.me) {
    return (
      <JoinForm
        code={code}
        state={state}
        onJoined={(newToken) => {
          saveToken(code, newToken);
          setToken(newToken);
          mutate();
        }}
        onInvalid={() => {
          clearToken(code);
          setToken(null);
        }}
        staleToken={Boolean(token)}
      />
    );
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
    return <Notice title="Dublaj başladı">Başlamadan önce rol seçmediğin için bu odada kayıt yapamazsın.</Notice>;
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
  staleToken,
  onJoined,
  onInvalid,
}: {
  code: string;
  state: RoomState;
  staleToken: boolean;
  onJoined: (token: string) => void;
  onInvalid: () => void;
}) {
  const profile = useProfile();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (staleToken) onInvalid();
  }, [staleToken, onInvalid]);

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
          Oda {code} · {state.memberCount} / {state.maxMembers} kişi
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

function MemberList({ state }: { state: RoomState }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-2 font-heading font-bold">Odadakiler</h2>
      <ul className="flex flex-col gap-1.5 text-sm">
        {state.members.map((m) => (
          <li key={m.id} className="flex justify-between gap-3">
            <span className="font-semibold">
              {m.name}
              {m.me && " (sen)"}
            </span>
            <span className="text-right text-muted-foreground">
              {m.characters.length ? `${m.characters.join(", ")} · rolü seçti` : "Rol seçmedi"}
            </span>
          </li>
        ))}
      </ul>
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

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(id);
  }, [query]);

  const { data, isLoading } = useSWR<{ clips: ClipSummary[] }>(
    state.isHost ? `/api/clips?q=${encodeURIComponent(debounced)}` : null,
    jsonFetcher,
    { keepPreviousData: true, revalidateOnFocus: false },
  );

  const pick = async (clip: ClipSummary) => {
    setBusyId(clip.id);
    setError(null);
    try {
      if (!clip.analyzed) {
        setStatus("Klip analiz ediliyor, replikler ve karakterler çıkarılıyor…");
        const response = await fetch("/api/diarize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: clip.videoUrl, clipId: clip.id }),
        });
        const result = (await response.json().catch(() => ({}))) as { segmentCount?: number; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Klip analiz edilemedi.");
        if (!result.segmentCount) throw new Error("Bu klipte konuşma algılanamadı.");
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

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold">Oda hazır, sıra klipte</h1>
          <p className="text-sm text-muted-foreground">
            Oda <span className="font-mono tracking-widest text-foreground">{code}</span> · {state.memberCount} /{" "}
            {state.maxMembers} kişi{state.hasPassword && " · şifreli"}
          </p>
        </div>
        <CopyLinkButton />
      </div>

      <MemberList state={state} />

      {state.isHost ? (
        <div className="flex flex-col gap-3">
          <h2 className="font-heading font-bold">Dublajı yapılacak klibi seç</h2>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Klip ara…"
              aria-label="Klip ara"
              className={`${inputClass} pl-9`}
            />
          </div>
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
                <button
                  type="button"
                  onClick={() => pick(c)}
                  disabled={busyId !== null}
                  className="flex w-full flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
                >
                  <ClipThumb
                    coverUrl={c.coverUrl}
                    videoUrl={c.videoUrl}
                    title={c.title}
                    sizes="(min-width: 1024px) 300px, (min-width: 640px) 50vw, 100vw"
                    className="aspect-video w-full"
                  />
                  <span className="flex flex-col gap-0.5 p-3">
                    <span className="line-clamp-2 font-semibold">{busyId === c.id ? "Hazırlanıyor…" : c.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {c.category} · {c.difficulty} ·{" "}
                      {c.analyzed ? `${c.speakerCount} karakter` : "seçince analiz edilir"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-muted-foreground">
          Oda sahibi klibi seçiyor… Seçildiğinde bu ekran otomatik olarak ilerleyecek.
        </p>
      )}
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
  const characters = [...new Set(clip.lines.map((l) => l.character))];
  const me = state.members.find((m) => m.me);
  const confirmed = me?.characters ?? [];
  const [selected, setSelected] = useState<string[]>(confirmed);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);

  const takenBy: Record<string, string> = {};
  for (const m of state.members) {
    if (m.me) continue;
    for (const c of m.characters) takenBy[c] = m.name;
  }

  const unchanged = selected.length === confirmed.length && selected.every((c) => confirmed.includes(c));
  const everyoneReady = state.members.every((m) => m.characters.length > 0);
  const pending = state.members.filter((m) => m.characters.length === 0).length;

  const toggle = (c: string) => setSelected((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));

  const claim = async () => {
    setBusy(true);
    setError(null);
    try {
      await roomRequest(`/${code}/characters`, token, { json: { characters: selected } });
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Karakter seçilemedi.");
    } finally {
      setBusy(false);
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
            Oda <span className="font-mono tracking-widest text-foreground">{code}</span> · {state.memberCount} / {state.maxMembers} kişi
            {state.hasPassword && " · şifreli"}
          </p>
        </div>
        <CopyLinkButton />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-heading font-bold">Hangi karakterleri seslendireceksin?</h2>
        <p className="text-sm text-muted-foreground">
          Bir karakter aynı anda yalnızca bir kişiye ait olabilir. Dublaj başlayınca roller kilitlenir.
        </p>
        <CharacterPicker characters={characters} selected={selected} takenBy={takenBy} onToggle={toggle} />
        {error && (
          <p role="alert" className="text-sm text-record">
            {error}
          </p>
        )}
        <button type="button" className={primaryBtn} onClick={claim} disabled={busy || selected.length === 0 || unchanged}>
          {busy ? "Kaydediliyor…" : confirmed.length > 0 && unchanged ? "Rollerin onaylandı" : "Rollerimi Onayla"}
        </button>
      </div>

      <MemberList state={state} />

      {state.isHost ? (
        <div className="flex flex-col gap-2">
          <button type="button" className={primaryBtn} onClick={start} disabled={!everyoneReady || starting}>
            <Play className="size-4" aria-hidden="true" />
            {starting ? "Başlatılıyor…" : "Dublajı Başlat"}
          </button>
          {!everyoneReady && (
            <p className="text-center text-sm text-muted-foreground">
              {pending} kişinin rol seçmesi bekleniyor. Herkes seçince başlatabilirsin.
            </p>
          )}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          Oda sahibinin dublajı başlatması bekleniyor. Başlayınca bu ekran otomatik ilerler.
        </p>
      )}
    </section>
  );
}
