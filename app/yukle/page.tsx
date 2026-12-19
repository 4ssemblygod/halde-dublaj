import type { Metadata } from "next";
import { UploadForm } from "@/components/upload/upload-form";

export const metadata: Metadata = {
  title: "Klip Yükle",
  description: "Kendi video klibini yükle, replikleri zaman çizelgesinde işaretle ve hemen dublajla.",
};

export default function UploadPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-4xl font-extrabold tracking-tight">Klip Yükle</h1>
        <p className="max-w-2xl leading-relaxed text-pretty text-muted-foreground">
          Videonu yükle; ses kanalı otomatik analiz edilip konuşmacılar, replik saniyeleri ve metinler
          çıkarılır. Sonuçları zaman çizelgesinde düzeltebilirsin. Yüklenen klipler şimdilik bu tarayıcı
          oturumunda saklanır.
        </p>
      </div>
      <UploadForm />
    </div>
  );
}
