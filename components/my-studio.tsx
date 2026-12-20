"use client";

import Link from "next/link";
import { Download, Mic } from "lucide-react";
import { useDubs, useUserClips } from "@/lib/clip-store";
import { ClipCard } from "./home/clip-card";

export function MyStudio() {
  const dubs = useDubs();
  const clips = useUserClips();

  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="dublajlarim" className="flex flex-col gap-4">
        <h2 id="dublajlarim" className="font-heading text-2xl font-bold">
          Dublajlarım
        </h2>
        {dubs.length === 0 ? (
          <div className="flex flex-col items-start gap-4 rounded-xl border border-dashed border-border p-8">
            <p className="text-muted-foreground">Henüz bir dublaj yapmadın.</p>
            <Link
              href="/#klipler"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              <Mic className="size-4" aria-hidden="true" />
              İlk dublajını yap
            </Link>
          </div>
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {dubs.map((dub) => (
              <li key={dub.id} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
                <video
                  src={dub.url}
                  controls
                  playsInline
                  poster={dub.coverUrl.startsWith("/") ? dub.coverUrl : undefined}
                  className="aspect-video w-full bg-background"
                >
                  <track kind="captions" />
                </video>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <h3 className="truncate font-heading font-bold">{dub.clipTitle}</h3>
                    <p className="text-xs text-muted-foreground">
                      {new Date(dub.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                  <a
                    href={dub.url}
                    download={`halde-dublaj-${dub.clipId}.${dub.extension}`}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted"
                  >
                    <Download className="size-4" aria-hidden="true" />
                    İndir
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="kliplerim" className="flex flex-col gap-4">
        <h2 id="kliplerim" className="font-heading text-2xl font-bold">
          Yüklediğim Klipler
        </h2>
        {clips.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-8 text-muted-foreground">
            Henüz klip yüklemedin.{" "}
            <Link href="/yukle" className="font-semibold text-foreground underline underline-offset-4">
              Klip yükle
            </Link>
          </p>
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {clips.map((clip) => (
              <li key={clip.id}>
                <ClipCard clip={clip} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
