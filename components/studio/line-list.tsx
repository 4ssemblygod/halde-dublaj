"use client";

import { Check, Circle } from "lucide-react";
import type { DubLine } from "@/lib/types";
import { cn, formatTimePrecise } from "@/lib/utils";

export function LineList({
  lines,
  activeIndex,
  recorded,
  disabled,
  onSelect,
}: {
  lines: DubLine[];
  activeIndex: number;
  recorded: Record<string, unknown>;
  disabled: boolean;
  onSelect: (index: number) => void;
}) {
  const doneCount = lines.filter((l) => recorded[l.id]).length;

  return (
    <section aria-labelledby="replikler-baslik" className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h2 id="replikler-baslik" className="font-heading font-bold">
          Replikler
        </h2>
        <span className="text-sm text-muted-foreground tabular-nums">
          {doneCount} / {lines.length} kaydedildi
        </span>
      </div>
      <ol className="flex flex-col">
        {lines.map((line, i) => {
          const done = Boolean(recorded[line.id]);
          const active = i === activeIndex;
          return (
            <li key={line.id}>
              <button
                type="button"
                onClick={() => onSelect(i)}
                disabled={disabled && !active}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex w-full items-start gap-3 border-b border-border px-5 py-3 text-left transition-colors last:border-0 disabled:cursor-not-allowed disabled:opacity-50",
                  active ? "bg-muted" : "hover:bg-muted/50",
                )}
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
                    <span className="font-semibold text-foreground">{line.character}</span>
                    <span className="tabular-nums">
                      {formatTimePrecise(line.start)} – {formatTimePrecise(line.end)}
                    </span>
                  </span>
                  <span className="text-sm leading-relaxed text-pretty">{line.text}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
