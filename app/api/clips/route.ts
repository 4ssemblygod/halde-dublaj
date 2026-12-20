import { getAllClips } from "@/lib/catalog-server";

const RESULT_LIMIT = 24;

export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim().toLocaleLowerCase("tr").slice(0, 80);
  const clips = await getAllClips();
  const matches = clips
    .filter((clip) => !query || clip.title.toLocaleLowerCase("tr").includes(query))
    .sort((a, b) => Number(b.lines.length > 0) - Number(a.lines.length > 0))
    .slice(0, RESULT_LIMIT)
    .map((clip) => ({
      id: clip.id,
      title: clip.title,
      category: clip.category,
      difficulty: clip.difficulty,
      coverUrl: clip.coverUrl,
      duration: clip.duration,
      videoUrl: clip.videoUrl,
      analyzed: clip.lines.length > 0,
      verified: clip.analyzed === true,
      speakerCount: clip.lines.length > 0 ? new Set(clip.lines.map((l) => l.character)).size : null,
    }));
  return Response.json({ clips: matches }, { headers: { "Cache-Control": "no-store" } });
}
