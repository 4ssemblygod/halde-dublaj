"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Download, Link2, Mic, Share2 } from "lucide-react";
import type { Clip } from "@/lib/types";

const btn =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function MergeResult({
  clip,
  url,
  extension,
  onRestart,
}: {
  clip: Clip;
  url: string;
  extension: string;
  onRestart: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const fileName = `halde-dublaj-${clip.id}.${extension}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const share = async () => {
    try {
      const blob = await fetch(url).then((r) => r.blob());
      const file = new File([blob], fileName, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${clip.title} — Halde Dublaj` });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: `${clip.title} — Halde Dublaj`, url: window.location.href });
        return;
      }
      await copyLink();
    } catch {}
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6 animate-rise-in">
      <div className="flex flex-col gap-2">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <Check className="size-4 text-primary" aria-hidden="true" />
          Dublaj hazır
        </p>
        <h1 className="font-heading text-4xl font-extrabold tracking-tight text-balance">{clip.title}</h1>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <video src={url} controls autoPlay playsInline className="aspect-video w-full bg-background">
          <track kind="captions" />
        </video>
      </div>

      <div className="flex flex-wrap gap-3">
        <a href={url} download={fileName} className={`${btn} bg-primary text-primary-foreground hover:opacity-90`}>
          <Download className="size-4" aria-hidden="true" />
          İndir (.{extension})
        </a>
        <button type="button" onClick={copyLink} className={`${btn} border border-border bg-card hover:bg-muted`}>
          <Link2 className="size-4" aria-hidden="true" />
          <span aria-live="polite">{copied ? "Link kopyalandı" : "Linki Kopyala"}</span>
        </button>
        <button type="button" onClick={share} className={`${btn} border border-border bg-card hover:bg-muted`}>
          <Share2 className="size-4" aria-hidden="true" />
          Paylaş
        </button>
        <button type="button" onClick={onRestart} className={`${btn} border border-border bg-card hover:bg-muted`}>
          <Mic className="size-4" aria-hidden="true" />
          Yeni Dublaj Yap
        </button>
      </div>

      <p className="text-sm leading-relaxed text-muted-foreground">
        Dublajın <Link href="/studyom" className="font-semibold text-foreground underline underline-offset-4">Stüdyom</Link>{" "}
        sayfasına da eklendi. Kalıcı paylaşım linki için depolama bağlantısı gerekir; şimdilik dosyayı indirip
        paylaşabilirsin.
      </p>
    </div>
  );
}
