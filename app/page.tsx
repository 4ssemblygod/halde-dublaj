import { Hero } from "@/components/home/hero";
import { ClipGallery } from "@/components/home/clip-gallery";
import { HowItWorks } from "@/components/home/how-it-works";
import { SAMPLE_CLIPS } from "@/lib/clips";
import { getCatalogClips } from "@/lib/catalog-server";

export default async function HomePage() {
  const catalogClips = await getCatalogClips();
  return (
    <>
      <Hero />
      <ClipGallery sampleClips={[...catalogClips, ...SAMPLE_CLIPS]} />
      <HowItWorks />
    </>
  );
}
