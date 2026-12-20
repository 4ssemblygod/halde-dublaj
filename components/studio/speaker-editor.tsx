"use client";

import { Plus } from "lucide-react";
import type { DubLine } from "@/lib/types";
import { formatTimePrecise } from "@/lib/utils";

export function nextSpeakerName(existing: string[]): string {
  let n = existing.length + 1;
  while (existing.includes(`Kişi ${n}`)) n += 1;
  return `Kişi ${n}`;
}

export function SpeakerEditor({
  lines,
  speakers,
  disabled,
  onReassign,
  onAddSpeaker,
}: {
  lines: DubLine[];
  speakers: string[];
  disabled: boolean;
  onReassign: (lineId: string, character: string) => void;
  onAddSpeaker: () => void;
}) {
  return (
    <section aria-labelledby="konusmaci-duzenle" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="konusmaci-duzenle" className="font-heading font-bold">
            Konuşmacıları düzenle
          </h2>
          <p className="text-sm text-muted-foreground text-pretty">
            Otomatik analiz bazen iki kişiyi tek kişi sayar. Videodaki kişi sayısı farklıysa yeni kişi ekle ve repliklerin
            sahibini değiştir.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddSpeaker}
          disabled={disabled}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="size-4" aria-hidden="true" />
          Kişi ekle
        </button>
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {lines.map((line) => (
          <li key={line.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-xs tabular-nums text-muted-foreground">
                {formatTimePrecise(line.start)} – {formatTimePrecise(line.end)}
              </span>
              <span className="line-clamp-2 text-sm leading-relaxed">{line.text}</span>
            </div>
            <label className="flex shrink-0 items-center gap-2 text-sm">
              <span className="sr-only">Replik sahibi</span>
              <select
                value={line.character}
                disabled={disabled}
                onChange={(event) => onReassign(line.id, event.target.value)}
                className="h-9 rounded-lg border border-border bg-background px-2 text-sm font-semibold disabled:opacity-50"
              >
                {speakers.map((speaker) => (
                  <option key={speaker} value={speaker}>
                    {speaker}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
