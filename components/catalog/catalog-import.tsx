"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { Eye, FileJson, ListPlus, Loader2, UploadCloud } from "lucide-react";
import type { Clip } from "@/lib/types";
import { useCatalogClips } from "@/lib/catalog/client";
import { cn, formatTime } from "@/lib/utils";

type Mode = "dosya" | "liste";
interface ImportItem {
  status: "yeni" | "yinelenen" | "gecersiz";
  key: string;
  clip?: Clip;
  reason?: string;
  sourceUrl?: string;
}
interface ImportResponse {
  dryRun: boolean;
  items: ImportItem[];
  added: number;
  duplicates: number;
  invalid: number;
}

const STATUS_LABEL: Record<ImportItem["status"], string> = {
  yeni: "Eklenecek",
  yinelenen: "Yinelenen — atlanır",
  gecersiz: "Okunamadı",
};

const fieldClass =
  "w-full rounded-lg border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function CatalogImport() {
  const { requiresToken, mutate } = useCatalogClips();
  const [mode, setMode] = useState<Mode>("dosya");
  const [file, setFile] = useState<{ name: string; kind: "json" | "csv"; content: string } | null>(null);
  const [text, setText] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState<"onizle" | "ekle" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportResponse | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const ids = { file: useId(), text: useId(), token: useId() };

  const payload = () => {
    if (mode === "dosya") return file ? { [file.kind]: file.content } : null;
    return text.trim() ? { text } : null;
  };

  const send = async (dryRun: boolean) => {
    const body = payload();
    if (!body) {
      setError(mode === "dosya" ? "Önce bir JSON veya CSV manifest seç." : "Önce en az bir kayıt yapıştır.");
      return;
    }
    setError(null);
    setBusy(dryRun ? "onizle" : "ekle");
    try {
      const res = await fetch("/api/catalog/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ ...body, dryRun }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Aktarım başarısız oldu.");
      if (dryRun) {
        setPreview(data);
        setResult(null);
      } else {
        setResult(data);
        setPreview(data);
        await mutate();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Aktarım başarısız oldu.");
    } finally {
      setBusy(null);
    }
  };

  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      setError("Manifest 2 MB'tan küçük olmalı.");
      return;
    }
    const kind = /\.csv$/i.test(f.name) || f.type.includes("csv") ? "csv" : "json";
    setFile({ name: f.name, kind, content: await f.text() });
    setPreview(null);
    setResult(null);
    setError(null);
  };

  const shown = preview?.items ?? [];
  const newCount = shown.filter((i) => i.status === "yeni").length;

  return (
    <div className="flex flex-col gap-8">
      <div role="tablist" aria-label="Aktarım yöntemi" className="flex gap-2">
        {(
          [
            ["dosya", "Manifest dosyası", FileJson],
            ["liste", "Liste yapıştır", ListPlus],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => {
              setMode(value);
              setPreview(null);
              setResult(null);
            }}
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium",
              mode === value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {mode === "dosya" ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={ids.file} className="text-sm font-semibold">
            JSON veya CSV manifest
          </label>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pickFile(e.dataTransfer.files[0]);
            }}
            className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card px-6 py-10 text-center hover:bg-muted"
          >
            <UploadCloud className="size-6 text-primary" aria-hidden="true" />
            <span className="font-medium">{file ? file.name : "Dosyayı sürükle ya da seç"}</span>
            <span className="text-sm text-muted-foreground">
              {file
                ? `${file.kind.toUpperCase()} · ${(file.content.length / 1024).toFixed(1)} KB`
                : "scripts/import-dublasana.mjs çıktısı veya kendi listen"}
            </span>
          </button>
          <input
            id={ids.file}
            ref={fileInput}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            className="sr-only"
            onChange={(e) => pickFile(e.target.files?.[0])}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor={ids.text} className="text-sm font-semibold">
            URL veya kayıt listesi
          </label>
          <textarea
            id={ids.text}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPreview(null);
              setResult(null);
            }}
            rows={8}
            spellCheck={false}
            placeholder={
              "https://dublasana.com/video/ornek-sahne\nBaşlık | https://ornek.com/klip.mp4 | https://ornek.com/kapak.jpg | Komedi\n{\"title\":\"Sahne\",\"videoUrl\":\"https://…/klip.mp4\"}"
            }
            className={`${fieldClass} py-3 font-mono leading-relaxed`}
          />
          <p className="text-sm leading-relaxed text-muted-foreground">
            Her satıra bir kayıt: katalog sayfası URL&apos;si, doğrudan video URL&apos;si, “başlık | video | kapak |
            kategori” ya da tek satırlık JSON.
          </p>
        </div>
      )}

      {requiresToken && (
        <div className="flex flex-col gap-2 sm:max-w-sm">
          <label htmlFor={ids.token} className="text-sm font-semibold">
            Aktarım anahtarı
          </label>
          <input
            id={ids.token}
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className={`${fieldClass} h-10`}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => send(true)}
          disabled={busy !== null}
          className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-5 font-semibold hover:bg-muted disabled:opacity-50"
        >
          {busy === "onizle" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          Önizle
        </button>
        <button
          type="button"
          onClick={() => send(false)}
          disabled={busy !== null || (preview !== null && newCount === 0)}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {busy === "ekle" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ListPlus className="size-4" aria-hidden="true" />}
          {preview && !result ? `${newCount} klibi galeriye ekle` : "Galeriye ekle"}
        </button>
      </div>

      <div aria-live="polite" className="flex flex-col gap-4">
        {error && <p className="rounded-lg border border-record bg-card px-4 py-3 text-sm">{error}</p>}
        {result && (
          <p className="rounded-lg border border-primary bg-card px-4 py-3 text-sm">
            {result.added} klip galeriye eklendi, {result.duplicates} yinelenen atlandı
            {result.invalid > 0 && `, ${result.invalid} kayıt okunamadı`}.{" "}
            <Link href="/#klipler" className="font-semibold underline underline-offset-4">
              Galeride gör
            </Link>
          </p>
        )}
        {shown.length > 0 && <PreviewList items={shown} />}
      </div>
    </div>
  );
}

function PreviewList({ items }: { items: ImportItem[] }) {
  return (
    <section aria-label="Önizleme" className="overflow-hidden rounded-xl border border-border bg-card">
      <ul className="flex flex-col">
        {items.map((item, i) => (
          <li
            key={`${item.key}-${i}`}
            className={cn("flex items-center gap-4 border-b border-border px-4 py-3 last:border-0", item.status !== "yeni" && "opacity-60")}
          >
            {item.clip ? (
              <img src={item.clip.coverUrl || "/placeholder.svg"} alt="" className="aspect-video w-24 shrink-0 rounded-md bg-muted object-cover" />
            ) : (
              <span className="aspect-video w-24 shrink-0 rounded-md bg-muted" aria-hidden="true" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-semibold">{item.clip?.title ?? item.sourceUrl ?? item.key}</span>
              <span className="truncate text-xs text-muted-foreground">
                {item.clip
                  ? `${item.clip.category} · ${item.clip.duration ? formatTime(item.clip.duration) : "süre videodan"} · ${item.clip.lines.length} replik`
                  : item.reason}
              </span>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
                item.status === "yeni" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {STATUS_LABEL[item.status]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
