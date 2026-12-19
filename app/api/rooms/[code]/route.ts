import { authMember, buildRoomState, jsonError, jsonOk, loadRoom } from "@/lib/rooms-server";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const room = await loadRoom(code);
  if (!room) return jsonError("Oda bulunamadı veya süresi doldu.", 404);
  const member = await authMember(request, room);
  return jsonOk(await buildRoomState(room, member));
}
