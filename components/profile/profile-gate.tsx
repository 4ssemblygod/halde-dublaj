"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AVATAR_COLORS, initials, onProfileEditorRequest, saveProfile, useProfile } from "@/lib/profile";
import { cn } from "@/lib/utils";

export function Avatar({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: color }}
      className={cn("flex shrink-0 items-center justify-center rounded-full font-bold text-white", className)}
    >
      {initials(name)}
    </span>
  );
}

export function ProfileGate() {
  const profile = useProfile();
  const [editing, setEditing] = useState(false);

  useEffect(() => onProfileEditorRequest(() => setEditing(true)), []);

  if (profile === undefined || (profile && !editing)) return null;
  return <ProfileDialog key={editing ? "edit" : "new"} initialName={profile?.name ?? ""} initialColor={profile?.color} closable={Boolean(profile)} onClose={() => setEditing(false)} />;
}

function ProfileDialog({
  initialName,
  initialColor,
  closable,
  onClose,
}: {
  initialName: string;
  initialColor?: string;
  closable: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState<string>(() => initialColor ?? AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]);
  const trimmed = name.replace(/\s+/g, " ").trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    saveProfile({ name: trimmed, color });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4 backdrop-blur-sm">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profil-baslik"
        className="flex w-full max-w-sm flex-col gap-5 rounded-2xl border border-border bg-card p-6"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <Avatar name={trimmed || "?"} color={color} className="size-16 text-xl" />
          <div>
            <h2 id="profil-baslik" className="font-heading text-xl font-extrabold">
              {closable ? "Profilini düzenle" : "Önce seni tanıyalım"}
            </h2>
            <p className="text-sm text-muted-foreground">Odalarda arkadaşların bu adla görecek.</p>
          </div>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Adın
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            required
            autoComplete="nickname"
            className="h-11 rounded-lg border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Renk</legend>
          <div className="flex flex-wrap gap-2">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={color === c}
                aria-label={`Renk ${c}`}
                onClick={() => setColor(c)}
                style={{ backgroundColor: c }}
                className={cn(
                  "size-9 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  color === c && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
                )}
              />
            ))}
          </div>
        </fieldset>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={!trimmed}
            className="h-11 flex-1 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40"
          >
            {closable ? "Kaydet" : "Devam Et"}
          </button>
          {closable && (
            <button type="button" onClick={onClose} className="h-11 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted">
              Vazgeç
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
