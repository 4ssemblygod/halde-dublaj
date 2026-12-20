"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, Mic, X } from "lucide-react";
import { ProfileChip } from "@/components/profile/profile-chip";

const NAV = [
  { href: "/#klipler", label: "Klipler" },
  { href: "/yukle", label: "Klip Yükle" },
  { href: "/#nasil-calisir", label: "Nasıl Çalışır?" },
  { href: "/studyom", label: "Profilim / Stüdyom" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2" onClick={() => setOpen(false)}>
          <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Mic className="size-4" aria-hidden="true" />
          </span>
          <span className="font-heading text-lg font-extrabold tracking-tight">Halde Dublaj</span>
        </Link>

        <nav aria-label="Ana menü" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
        <ProfileChip />
        <button
          type="button"
          className="flex size-10 items-center justify-center rounded-md text-foreground hover:bg-card md:hidden"
          aria-expanded={open}
          aria-controls="mobil-menu"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
          <span className="sr-only">Menüyü {open ? "kapat" : "aç"}</span>
        </button>
        </div>
      </div>

      {open && (
        <nav id="mobil-menu" aria-label="Mobil menü" className="border-t border-border md:hidden">
          <ul className="flex flex-col p-2">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-3 py-3 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
