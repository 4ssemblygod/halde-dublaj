import type { Metadata } from "next";
import { MyStudio } from "@/components/my-studio";

export const metadata: Metadata = {
  title: "Stüdyom",
  description: "Bu oturumda yaptığın dublajlar ve yüklediğin klipler.",
};

export default function MyStudioPage() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-4xl font-extrabold tracking-tight">Stüdyom</h1>
        <p className="leading-relaxed text-muted-foreground">
          Bu oturumda yaptığın dublajlar ve yüklediğin klipler burada. Kalıcı profil için hesap sistemi
          eklenebilir.
        </p>
      </div>
      <MyStudio />
    </div>
  );
}
