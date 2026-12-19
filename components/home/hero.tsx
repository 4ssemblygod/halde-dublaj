import Image from "next/image";
import Link from "next/link";
import { Mic, Upload } from "lucide-react";

const BAR_HEIGHTS = [30, 55, 80, 45, 90, 60, 35, 70, 95, 50, 40, 75, 85, 45, 30, 65, 90, 55, 40, 70];

export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1.05fr_1fr]">
        <div className="flex flex-col gap-6 animate-rise-in">
          <p className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <span className="size-2 rounded-full bg-record animate-rec-pulse" aria-hidden="true" />
            Tarayıcında çalışan dublaj stüdyosu
          </p>
          <h1 className="font-heading text-5xl leading-[1.02] font-extrabold tracking-tight text-balance sm:text-6xl lg:text-7xl">
            Kendi Sesinle Sahneyi Devral
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-pretty text-muted-foreground">
            Bir klip seç, replikleri tek tek kendi sesinle kaydet. Halde Dublaj sesini videoyla
            otomatik birleştirsin, sen de paylaş.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="#klipler"
              className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Mic className="size-5" aria-hidden="true" />
              Hemen Dublaj Yap
            </Link>
            <Link
              href="/yukle"
              className="inline-flex h-12 items-center gap-2 rounded-lg border border-border bg-card px-6 font-semibold text-card-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Upload className="size-5" aria-hidden="true" />
              Klip Yükle
            </Link>
          </div>
        </div>

        <div
          className="relative animate-rise-in [animation-delay:150ms]"
          aria-label="Dublaj stüdyosu önizlemesi"
          role="img"
        >
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-2xl shadow-primary/10">
            <div className="relative aspect-video">
              <Image
                src="/clips/kopruda-ayrilik.jpg"
                alt=""
                fill
                priority
                sizes="(min-width: 1024px) 560px, 100vw"
                className="object-cover"
              />
              <span className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-md bg-record px-2.5 py-1 text-xs font-bold tracking-wider text-record-foreground">
                <span className="size-2 rounded-full bg-record-foreground animate-rec-pulse" />
                KAYITTA
              </span>
              <span className="absolute top-3 right-3 rounded-md bg-background/80 px-2 py-1 text-xs font-medium tabular-nums">
                Replik 2 / 4
              </span>
            </div>
            <div className="flex flex-col gap-4 p-5">
              <p className="font-heading text-xl leading-snug font-bold text-balance">
                <span className="text-muted-foreground">Tom:</span> “Bak Celia, herkes kendi
                tutkusunun peşinden gitmeli.”
              </p>
              <div className="flex h-12 items-end gap-1">
                {BAR_HEIGHTS.map((h, i) => (
                  <span
                    key={i}
                    className="flex-1 rounded-sm bg-record"
                    style={{ height: `${h}%`, opacity: 0.45 + (h / 100) * 0.55 }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
