"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { CATEGORIES, type Category, type Clip } from "@/lib/types";
import { useUserClips } from "@/lib/clip-store";
import { cn } from "@/lib/utils";
import { ClipCard } from "./clip-card";

type Filter = "Tümü" | Category;
const FILTERS: Filter[] = ["Tümü", ...CATEGORIES];

export function ClipGallery({ sampleClips }: { sampleClips: Clip[] }) {
  const userClips = useUserClips();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("Tümü");

  const allClips = useMemo(() => [...userClips, ...sampleClips], [userClips, sampleClips]);

  const matchingQuery = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    if (!q) return allClips;
    return allClips.filter((clip) => {
      const haystack = [clip.title, clip.description, ...clip.lines.map((l) => `${l.character} ${l.text}`)]
        .join(" ")
        .toLocaleLowerCase("tr");
      return haystack.includes(q);
    });
  }, [query, allClips]);

  const counts = useMemo(() => {
    const result: Record<Filter, number> = { Tümü: matchingQuery.length } as Record<Filter, number>;
    for (const category of CATEGORIES) {
      result[category] = matchingQuery.filter((clip) => clip.category === category).length;
    }
    return result;
  }, [matchingQuery]);

  const clips = useMemo(
    () => (filter === "Tümü" ? matchingQuery : matchingQuery.filter((clip) => clip.category === filter)),
    [matchingQuery, filter],
  );

  return (
    <section id="klipler" className="scroll-mt-16">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-16 sm:px-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-2">
            <h2 className="font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">Klipler</h2>
            <p className="leading-relaxed text-muted-foreground">
              Bir sahne seç ve replikleri kendi sesinle yeniden yaz.
            </p>
          </div>
          <label className="relative w-full md:w-80">
            <span className="sr-only">Klip veya replik ara</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Klip, karakter veya replik ara…"
              className="h-11 w-full rounded-lg border border-border bg-card pr-3 pl-9 text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
        </div>

        <div role="group" aria-label="Kategori filtresi" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                filter === f
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {f}
              <span className="text-xs tabular-nums opacity-70">{counts[f]}</span>
            </button>
          ))}
        </div>

        {clips.length > 0 ? (
          <>
            <p className="text-sm text-muted-foreground" role="status">
              {filter === "Tümü" ? `${clips.length} klip` : `${filter} · ${clips.length} klip`}
            </p>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {clips.map((clip) => (
                <li key={clip.id}>
                  <ClipCard clip={clip} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">
            Bu aramaya uygun klip bulunamadı.
          </p>
        )}
      </div>
    </section>
  );
}
