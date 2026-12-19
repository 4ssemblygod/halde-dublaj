import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { RoomView } from "@/components/room/room-view";
import { getRoomClip, loadRoom } from "@/lib/rooms-server";

export const metadata: Metadata = { title: "Dublaj Odası", robots: { index: false } };

type Params = Promise<{ code: string }>;

export default function RoomPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<div className="mx-auto h-64 w-full max-w-md animate-pulse rounded-xl bg-card" />}>
      <RoomLoader params={params} />
    </Suspense>
  );
}

async function RoomLoader({ params }: { params: Params }) {
  const { code } = await params;
  const normalized = code.toUpperCase();
  const room = await loadRoom(normalized);
  const clip = room ? await getRoomClip(room.clip_id) : null;
  if (!clip) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-24 text-center">
        <h1 className="font-heading text-3xl font-extrabold">Oda bulunamadı</h1>
        <p className="leading-relaxed text-muted-foreground">
          Oda kodu hatalı olabilir ya da odanın 24 saatlik süresi dolmuş.
        </p>
        <Link href="/#klipler" className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground">
          Kliplere dön
        </Link>
      </div>
    );
  }
  return <RoomView code={normalized} clip={clip} />;
}
