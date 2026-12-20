"use client";

import { Check, Clock, Wand2 } from "lucide-react";
import type { RoomMember } from "@/lib/room-client";
import { cn } from "@/lib/utils";

const btn =
  "inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40";

export function WaitPanel({
  members,
  isHost,
  merging,
  error,
  onEdit,
  onMerge,
}: {
  members: RoomMember[];
  isHost: boolean;
  merging: boolean;
  error: string | null;
  onEdit: () => void;
  onMerge: () => void;
}) {
  const waiting = members.filter((m) => !m.ready).length;
  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start" aria-label="Oda durumu">
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4" aria-live="polite">
        <h2 className="font-heading font-bold">
          {merging ? "Birleştiriliyor…" : waiting > 0 ? `${waiting} kişi bekleniyor` : "Herkes hazır"}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {isHost
            ? "Herkes hazır olunca dublajları sen birleştirirsin; sesler herkesin ekranında birleşir."
            : "Herkes hazır olunca oda sahibi dublajları birleştirecek."}
        </p>
        <ul className="flex flex-col gap-2">
          {members.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-semibold">
                  {m.name}
                  {m.me && " (sen)"}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {m.characters.length ? m.characters.join(", ") : "Karakter seçmedi"}
                </span>
              </span>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 text-xs font-semibold",
                  m.ready ? "text-primary" : "text-muted-foreground",
                )}
              >
                {m.ready ? <Check className="size-4" aria-hidden="true" /> : <Clock className="size-4" aria-hidden="true" />}
                {m.ready ? "Hazır" : "Bekleniyor"}
              </span>
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="text-xs leading-relaxed text-record">
            {error}
          </p>
        )}
      </section>
      <div className="flex flex-col gap-2">
        {isHost && (
          <button
            type="button"
            onClick={onMerge}
            disabled={merging || waiting > 0}
            className={cn(btn, "bg-primary text-primary-foreground hover:opacity-90")}
          >
            <Wand2 className="size-4" aria-hidden="true" />
            {waiting > 0 ? "Herkesin hazır olması bekleniyor" : "Dublajları Birleştir"}
          </button>
        )}
        <button
          type="button"
          onClick={onEdit}
          disabled={merging}
          className={cn(btn, "border border-border bg-background hover:bg-muted")}
        >
          Kayıtlarımı düzenle
        </button>
      </div>
    </aside>
  );
}
