import type { Metadata } from "next";
import { CatalogImport } from "@/components/catalog/catalog-import";

export const metadata: Metadata = {
  title: "Katalog Aktar | Halde Dublaj",
  description: "dublasana.com katalog kayıtlarını JSON/CSV manifest veya URL listesiyle klip galerisine toplu aktar.",
};

export default function CatalogImportPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-10 sm:px-6 lg:py-14">
      <div className="flex flex-col gap-3">
        <h1 className="font-heading text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">Katalog Aktar</h1>
        <p className="max-w-2xl leading-relaxed text-pretty text-muted-foreground">
          dublasana.com katalog kayıtlarını manifest dosyasıyla ya da liste yapıştırarak aktar. Önizlemede yinelenenler
          işaretlenir ve atlanır; yeni klipler doğrudan galeriye eklenir.
        </p>
      </div>
      <CatalogImport />
    </main>
  );
}
