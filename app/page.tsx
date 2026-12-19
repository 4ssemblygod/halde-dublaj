import { Hero } from "@/components/home/hero";
import { ClipGallery } from "@/components/home/clip-gallery";
import { HowItWorks } from "@/components/home/how-it-works";
import { SAMPLE_CLIPS } from "@/lib/clips";

export default function HomePage() {
  return (
    <>
      <Hero />
      <ClipGallery sampleClips={SAMPLE_CLIPS} />
      <HowItWorks />
    </>
  );
}
