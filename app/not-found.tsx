import type { Metadata } from "next";
import Link from "next/link";
import { Compass } from "lucide-react";

export const metadata: Metadata = {
  title: "Sayfa bulunamadı",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl border border-border bg-card text-primary">
        <Compass className="size-7" aria-hidden="true" />
      </span>
      <p className="font-mono text-sm font-semibold tracking-widest text-muted-foreground">404</p>
      <h1 className="font-heading text-3xl font-extrabold tracking-tight text-balance">Bu sahne bulunamadı</h1>
      <p className="leading-relaxed text-pretty text-muted-foreground">
        Aradığın sayfa taşınmış ya da hiç var olmamış olabilir. Kliplere dönüp yeni bir sahne seçebilirsin.
      </p>
      <Link
        href="/#klipler"
        className="mt-2 inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        Kliplere dön
      </Link>
    </main>
  );
}
