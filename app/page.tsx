import { Suspense } from "react";
import { Hero } from "@/components/home/hero";
import { ClipGallery } from "@/components/home/clip-gallery";
import { HowItWorks } from "@/components/home/how-it-works";
import { SAMPLE_CLIPS } from "@/lib/clips";
import { getCatalogClips } from "@/lib/catalog-server";

async function CatalogGallery() {
  const catalogClips = await getCatalogClips();
  return <ClipGallery sampleClips={[...catalogClips, ...SAMPLE_CLIPS]} />;
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <Suspense fallback={<ClipGallery sampleClips={SAMPLE_CLIPS} />}>
        <CatalogGallery />
      </Suspense>
      <HowItWorks />
    </>
  );
}
