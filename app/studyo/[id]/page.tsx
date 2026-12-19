import { Suspense } from "react";
import { Studio } from "@/components/studio/studio";

type Params = Promise<{ id: string }>;

export default function StudioPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<StudioSkeleton />}>
      <StudioLoader params={params} />
    </Suspense>
  );
}

async function StudioLoader({ params }: { params: Params }) {
  const { id } = await params;
  return <Studio clipId={id} />;
}

function StudioSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_380px]">
      <div className="aspect-video animate-pulse rounded-xl bg-card" />
      <div className="h-96 animate-pulse rounded-xl bg-card" />
    </div>
  );
}
