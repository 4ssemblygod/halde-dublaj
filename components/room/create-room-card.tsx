"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Users } from "lucide-react";
import { roomRequest, saveToken } from "@/lib/room-client";
import { useProfile } from "@/lib/profile";
import { Avatar } from "@/components/profile/profile-gate";

const inputClass =
  "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function CreateRoomCard({ clipId }: { clipId?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const profile = useProfile();
  const [maxMembers, setMaxMembers] = useState(4);
  const [password, setPassword] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      const { code, token } = await roomRequest<{ code: string; token: string }>("", null, {
        json: { clipId, name: profile.name, maxMembers, password: password || undefined },
      });
      saveToken(code, token);
      router.push(`/oda/${code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Oda oluşturulamadı.");
      setBusy(false);
    }
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code) router.push(`/oda/${code}`);
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-heading font-bold">
            <Users className="size-4" aria-hidden="true" /> Arkadaşlarınla dublaj yap
          </h2>
          <p className="text-sm text-muted-foreground">
            Kaç kişi katılacağını seç ve odayı aç; oda sahibi klibi seçsin, herkes rolünü tek tıkla alsın; tüm roller dolunca dublaj otomatik başlar.
          </p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="h-11 shrink-0 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Oda Aç
          </button>
        )}
      </div>

      {open && (
        <form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
          {profile && (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <Avatar name={profile.name} color={profile.color} className="size-8 text-xs" />
              <span>
                <span className="block text-xs text-muted-foreground">Oda sahibi</span>
                <span className="font-semibold">{profile.name}</span>
              </span>
            </div>
          )}
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Şifre (isteğe bağlı)
            <input type="password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} minLength={4} maxLength={64} placeholder="Boş bırakırsan herkes katılabilir" />
          </label>
          <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
            <legend className="mb-1.5 text-sm font-semibold">Kaç kişi katılacak?</legend>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={maxMembers === n}
                  onClick={() => setMaxMembers(n)}
                  className={`size-11 rounded-lg border text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                    maxMembers === n
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-record sm:col-span-2">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !profile}
            className="h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40 sm:col-span-2"
          >
            {busy ? "Oda açılıyor…" : "Odayı Oluştur"}
          </button>
        </form>
      )}

      <form onSubmit={join} className="flex gap-2 border-t border-border pt-4">
        <input
          className={`${inputClass} font-mono uppercase tracking-widest`}
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value)}
          maxLength={6}
          placeholder="Oda kodu"
          aria-label="Oda kodu"
        />
        <button type="submit" className="h-11 shrink-0 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted">
          Katıl
        </button>
      </form>
    </section>
  );
}
