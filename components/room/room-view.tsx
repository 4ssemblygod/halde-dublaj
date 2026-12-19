"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Lock } from "lucide-react";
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
import { CharacterPicker } from "@/components/studio/character-picker";
import { StudioSession } from "@/components/studio/studio";

const inputClass =
  "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const primaryBtn =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40";

export function RoomView({ code, clips }: { code: string; clips: Clip[] }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setToken(getToken(code));
  }, [code]);

  const { data: state, error, mutate } = useRoomState(code, token);
  const clip = state?.clipId ? clips.find((c) => c.id === state.clipId) : undefined;

  if (error?.status === 404) {
    return (
      <Notice title="Oda bulunamadı">
        Oda kodu hatalı olabilir ya da odanın 24 saatlik süresi dolmuş.
      </Notice>
    );
  }
  if (token === undefined || !state) {
    return <div className="mx-auto h-64 w-full max-w-md animate-pulse rounded-xl bg-card" />;
  }

  if (!token || !state.me) {
    return (
      <JoinForm
        code={code}
        title={clip?.title ?? "Dublaj Odası"}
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

  if (!state.clipId || !clip) {
    return (
      <ClipStep
        code={code}
        state={state}
        clips={clips}
        token={token}
        missing={Boolean(state.clipId)}
        onPicked={async () => {
          await mutate();
        }}
      />
    );
  }

  const me = state.members.find((m) => m.me);
  const myCharacters = me?.characters ?? [];

  if (editing || myCharacters.length === 0) {
    return (
      <Lobby
        code={code}
        clip={clip}
        state={state}
        token={token}
        canCancel={myCharacters.length > 0}
        onCancel={() => setEditing(false)}
        onClaimed={async () => {
          setEditing(false);
          await mutate();
        }}
      />
    );
  }

  return (
    <StudioSession
      key={myCharacters.join("|")}
      clip={clip}
      room={{
        code,
        state,
        myCharacters,
        onChangeCharacters: () => setEditing(true),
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

function JoinForm({
  code,
  title,
  state,
  staleToken,
  onJoined,
  onInvalid,
}: {
  code: string;
  title: string;
  state: RoomState;
  staleToken: boolean;
  onJoined: (token: string) => void;
  onInvalid: () => void;
}) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (staleToken) onInvalid();
  }, [staleToken, onInvalid]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { token } = await roomRequest<{ token: string }>(`/${code}/join`, null, {
        json: { name, password: password || undefined },
      });
      onJoined(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Odaya katılınamadı.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-16">
      <div>
        <h1 className="font-heading text-2xl font-extrabold">{title}</h1>
        <p className="text-sm text-muted-foreground">
          Oda {code} · {state.memberCount} / {state.maxMembers} kişi
        </p>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        İsmin
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={24} required autoComplete="nickname" />
      </label>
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
      <button type="submit" className={primaryBtn} disabled={busy || !name.trim()}>
        {busy ? "Katılınıyor…" : "Odaya Katıl"}
      </button>
    </form>
  );
}

function ClipStep({
  code,
  state,
  clips,
  token,
  missing,
  onPicked,
}: {
  code: string;
  state: RoomState;
  clips: Clip[];
  token: string;
  missing: boolean;
  onPicked: () => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const pick = async (clipId: string) => {
    setBusyId(clipId);
    setError(null);
    try {
      await roomRequest(`/${code}/clip`, token, { json: { clipId } });
      await onPicked();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Klip seçilemedi.");
    } finally {
      setBusyId(null);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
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
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted"
        >
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? "Kopyalandı" : "Davet linkini kopyala"}
        </button>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 font-heading font-bold">Odadakiler</h2>
        <ul className="flex flex-wrap gap-2 text-sm">
          {state.members.map((m) => (
            <li key={m.id} className="rounded-full border border-border px-3 py-1 font-semibold">
              {m.name}
              {m.me && " (sen)"}
            </li>
          ))}
        </ul>
      </div>

      {missing && <p className="text-sm text-record">Seçilen klip bulunamadı.</p>}
      {state.isHost ? (
        <div className="flex flex-col gap-3">
          <h2 className="font-heading font-bold">Dublajı yapılacak klibi seç</h2>
          {error && (
            <p role="alert" className="text-sm text-record">
              {error}
            </p>
          )}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {clips
              .filter((c) => c.lines.length > 0)
              .map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => pick(c.id)}
                    disabled={busyId !== null}
                    className="flex w-full flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.coverUrl || "/placeholder.svg"} alt="" className="aspect-video w-full object-cover" />
                    <span className="flex flex-col gap-0.5 p-3">
                      <span className="font-semibold">{busyId === c.id ? "Seçiliyor…" : c.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {c.category} · {c.difficulty} · {new Set(c.lines.map((l) => l.character)).size} karakter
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
  canCancel,
  onCancel,
  onClaimed,
}: {
  code: string;
  clip: Clip;
  state: RoomState;
  token: string;
  canCancel: boolean;
  onCancel: () => void;
  onClaimed: () => Promise<void>;
}) {
  const characters = [...new Set(clip.lines.map((l) => l.character))];
  const me = state.members.find((m) => m.me);
  const [selected, setSelected] = useState<string[]>(me?.characters ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const takenBy: Record<string, string> = {};
  for (const m of state.members) {
    if (m.me) continue;
    for (const c of m.characters) takenBy[c] = m.name;
  }

  const toggle = (c: string) =>
    setSelected((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));

  const claim = async () => {
    setBusy(true);
    setError(null);
    try {
      await roomRequest(`/${code}/characters`, token, { json: { characters: selected } });
      await onClaimed();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Karakter seçilemedi.");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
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
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted"
        >
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? "Kopyalandı" : "Davet linkini kopyala"}
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-heading font-bold">Hangi karakterleri seslendireceksin?</h2>
        <p className="text-sm text-muted-foreground">Bir karakter aynı anda yalnızca bir kişiye ait olabilir.</p>
        <CharacterPicker characters={characters} selected={selected} takenBy={takenBy} onToggle={toggle} />
        {error && (
          <p role="alert" className="text-sm text-record">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" className={primaryBtn} onClick={claim} disabled={busy || selected.length === 0}>
            {busy ? "Kaydediliyor…" : "Karakterlerimi Onayla"}
          </button>
          {canCancel && (
            <button type="button" onClick={onCancel} className="h-11 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted">
              Vazgeç
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 font-heading font-bold">Odadakiler</h2>
        <ul className="flex flex-col gap-1.5 text-sm">
          {state.members.map((m) => (
            <li key={m.id} className="flex justify-between gap-3">
              <span className="font-semibold">
                {m.name}
                {m.me && " (sen)"}
              </span>
              <span className="text-muted-foreground">{m.characters.length ? m.characters.join(", ") : "Karakter seçmedi"}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
