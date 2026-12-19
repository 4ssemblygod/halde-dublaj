"use client";

import { useState } from "react";
import { AudioLines, Check, Circle, Loader2, Pencil } from "lucide-react";
import type { DubLine } from "@/lib/types";
import { ALL_SPEAKERS, speakerOf, type SpeakerSummary } from "@/lib/speakers";
import { cn, formatTimeCs } from "@/lib/utils";
import { SpeakerPicker } from "@/components/speaker-picker";

const fieldClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";
const round = (n: number) => Math.round(n * 100) / 100;

export function LineList({
  lines,
  activeIndex,
  recorded,
  disabled,
  onSelect,
  speakers,
  speakerFilter,
  onSpeakerChange,
  positions,
  errors,
  duration,
  onEdit,
  onDetect,
  detecting,
  detectMessage,
}: {
  lines: DubLine[];
  activeIndex: number;
  recorded: Record<string, unknown>;
  disabled: boolean;
  onSelect: (index: number) => void;
  speakers: SpeakerSummary[];
  speakerFilter: string;
  onSpeakerChange: (speaker: string) => void;
  positions: Record<string, { index: number; total: number }>;
  errors: Record<string, string>;
  duration: number;
  onEdit: (id: string, patch: Partial<DubLine>) => void;
  onDetect: () => void;
  detecting: boolean;
  detectMessage: string | null;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const visible = lines
    .map((line, i) => ({ line, i }))
    .filter(({ line }) => speakerFilter === ALL_SPEAKERS || speakerOf(line) === speakerFilter);
  const doneCount = visible.filter(({ line }) => recorded[line.id]).length;

  return (
    <section aria-labelledby="replikler-baslik" className="rounded-xl border border-border bg-card">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="replikler-baslik" className="font-heading font-bold">
            Replikler
          </h2>
          <span className="text-sm text-muted-foreground tabular-nums">
            {doneCount} / {visible.length} kaydedildi
          </span>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SpeakerPicker
            speakers={speakers}
            value={speakerFilter}
            onChange={onSpeakerChange}
            disabled={disabled}
            className="flex-1"
          />
          <button
            type="button"
            onClick={onDetect}
            disabled={disabled || detecting}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            {detecting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <AudioLines className="size-4" aria-hidden="true" />
            )}
            {detecting ? "Algılanıyor…" : "Otomatik algıla"}
          </button>
        </div>
        {detectMessage && (
          <p role="status" className="text-xs leading-relaxed text-muted-foreground">
            {detectMessage}
          </p>
        )}
      </div>
      <ol className="flex flex-col">
        {visible.map(({ line, i }) => {
          const done = Boolean(recorded[line.id]);
          const active = i === activeIndex;
          const isEditing = editing === line.id;
          const pos = positions[line.id];
          return (
            <li key={line.id} className="border-b border-border last:border-0">
              <div className={cn("flex items-stretch", active ? "bg-muted" : "hover:bg-muted/50")}>
                <button
                  type="button"
                  onClick={() => onSelect(i)}
                  disabled={disabled && !active}
                  aria-current={active ? "step" : undefined}
                  className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span
                    className={cn(
                      "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
                      done ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                    )}
                  >
                    {done ? <Check className="size-3" aria-hidden="true" /> : <Circle className="size-4" aria-hidden="true" />}
                    <span className="sr-only">{done ? "Kaydedildi" : "Kaydedilmedi"}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">
                        <span className="font-semibold text-foreground">{speakerOf(line)}</span>
                        {pos && <span className="tabular-nums"> · {pos.index}/{pos.total}</span>}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatTimeCs(line.start)} – {formatTimeCs(line.end)}
                      </span>
                    </span>
                    <span className={cn("text-sm leading-relaxed text-pretty", !line.text && "text-muted-foreground italic")}>
                      {line.text || "Metin yok — düzenleyerek ekle"}
                    </span>
                    {errors[line.id] && <span className="text-xs text-record">{errors[line.id]}</span>}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(isEditing ? null : line.id)}
                  disabled={disabled}
                  aria-expanded={isEditing}
                  aria-controls={`duzenle-${line.id}`}
                  className="flex w-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  <span className="sr-only">Repliği düzenle</span>
                </button>
              </div>
              {isEditing && (
                <div id={`duzenle-${line.id}`} className="flex flex-col gap-3 bg-background/40 px-5 py-4">
                  <div className="grid grid-cols-2 gap-3">
                    {(["start", "end"] as const).map((key) => (
                      <label key={key} className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                        {key === "start" ? "Başlangıç (sn)" : "Bitiş (sn)"}
                        <input
                          type="number"
                          step={0.01}
                          min={0}
                          max={Number.isFinite(duration) ? round(duration) : undefined}
                          className={fieldClass}
                          value={line[key]}
                          onChange={(e) => onEdit(line.id, { [key]: round(Number(e.target.value)) })}
                        />
                      </label>
                    ))}
                  </div>
                  <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                    Konuşmacı / Karakter
                    <input
                      className={fieldClass}
                      value={line.character}
                      maxLength={30}
                      onChange={(e) => onEdit(line.id, { character: e.target.value, speaker: e.target.value })}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                    Replik metni
                    <textarea
                      className={`${fieldClass} h-20 resize-none py-2 leading-relaxed`}
                      value={line.text}
                      maxLength={160}
                      onChange={(e) => onEdit(line.id, { text: e.target.value })}
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">Zamanı değişen repliğin kaydı sıfırlanır.</p>
                </div>
              )}
            </li>
          );
        })}
        {visible.length === 0 && (
          <li className="px-5 py-8 text-center text-sm text-muted-foreground">Bu konuşmacıya ait replik yok.</li>
        )}
      </ol>
    </section>
  );
}
