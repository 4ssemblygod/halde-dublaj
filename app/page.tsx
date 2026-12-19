import { Suspense } from "react";
import { Hero } from "@/components/home/hero";
import { ClipGallery } from "@/components/home/clip-gallery";
import { CreateRoomCard } from "@/components/room/create-room-card";
import { HowItWorks } from "@/components/home/how-it-works";
import { SAMPLE_CLIPS } from "@/lib/clips";
import { getCatalogClips } from "@/lib/catalog-server";
import { getDublasanaClips } from "@/lib/dublasana-clips";

async function CatalogGallery() {
  const catalogClips = await getCatalogClips();
  return <ClipGallery sampleClips={[...catalogClips, ...SAMPLE_CLIPS, ...getDublasanaClips()]} />;
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <div className="mx-auto w-full max-w-3xl px-4 pb-8">
        <CreateRoomCard />
      </div>
      <Suspense fallback={<ClipGallery sampleClips={SAMPLE_CLIPS} />}>
        <CatalogGallery />
      </Suspense>
      <HowItWorks />
    </>
  );
}
