"use client";

import { Check, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

export function CharacterPicker({
  characters,
  selected,
  takenBy = {},
  disabled,
  onToggle,
}: {
  characters: string[];
  selected: string[];
  takenBy?: Record<string, string>;
  disabled?: boolean;
  onToggle: (character: string) => void;
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {characters.map((character) => {
        const on = selected.includes(character);
        const owner = takenBy[character];
        return (
          <li key={character}>
            <button
              type="button"
              aria-pressed={on}
              disabled={disabled || Boolean(owner)}
              onClick={() => onToggle(character)}
              className={cn(
                "inline-flex h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed",
                on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
                owner && "opacity-60",
              )}
            >
              {owner ? <Lock className="size-4" aria-hidden="true" /> : on ? <Check className="size-4" aria-hidden="true" /> : null}
              {character}
              {owner && <span className="text-xs font-normal">({owner})</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
