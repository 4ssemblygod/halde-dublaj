"use client";

import { useId } from "react";
import { Users } from "lucide-react";
import { ALL_SPEAKERS, type SpeakerSummary } from "@/lib/speakers";
import { cn } from "@/lib/utils";

export function SpeakerPicker({
  speakers,
  value,
  onChange,
  disabled,
  className,
}: {
  speakers: SpeakerSummary[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  const total = speakers.reduce((sum, s) => sum + s.count, 0);
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <label htmlFor={id} className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <Users className="size-4" aria-hidden="true" />
        Konuşmacı
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
      >
        <option value={ALL_SPEAKERS}>Tüm konuşmacılar ({total} replik)</option>
        {speakers.map((s) => (
          <option key={s.label} value={s.label}>
            {s.label} ({s.count} replik)
          </option>
        ))}
      </select>
    </div>
  );
}
