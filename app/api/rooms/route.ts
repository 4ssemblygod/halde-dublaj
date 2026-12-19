import {
  cleanName,
  cleanPassword,
  db,
  getRoomClip,
  hashPassword,
  hashToken,
  jsonError,
  jsonOk,
  newRoomCode,
  newToken,
} from "@/lib/rooms-server";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Geçersiz istek.", 400);

  const name = cleanName(body.name);
  if (!name) return jsonError("1–24 karakterlik bir isim yaz.", 400);
  const password = cleanPassword(body.password);
  if (!password.ok) return jsonError("Şifre 4–64 karakter olmalı.", 400);
  const maxMembers = Number(body.maxMembers ?? 4);
  if (!Number.isInteger(maxMembers) || maxMembers < 1 || maxMembers > 8) {
    return jsonError("Kişi sayısı 1 ile 8 arasında olmalı.", 400);
  }
  let clipId: string | null = null;
  if (body.clipId !== undefined && body.clipId !== null) {
    if (typeof body.clipId !== "string" || body.clipId.length > 120) return jsonError("Geçersiz klip.", 400);
    const clip = await getRoomClip(body.clipId);
    if (!clip || clip.lines.length === 0) return jsonError("Bu klip için oda açılamıyor.", 404);
    clipId = clip.id;
  }

  const secret = password.value ? await hashPassword(password.value) : null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newRoomCode();
    const { data, error } = await db()
      .from("dub_rooms")
      .insert({
        code,
        clip_id: clipId,
        max_members: maxMembers,
        password_hash: secret?.hash ?? null,
        password_salt: secret?.salt ?? null,
      })
      .select("id")
      .single();
    if (error) {
      if (error.code === "23505") continue;
      return jsonError("Oda oluşturulamadı.", 500);
    }
    const token = newToken();
    const joined = await db().rpc("dub_join_room", {
      p_room: (data as { id: string }).id,
      p_token_hash: hashToken(token),
      p_name: name,
    });
    if (joined.error) return jsonError("Oda oluşturulamadı.", 500);
    return jsonOk({ code, token });
  }
  return jsonError("Oda oluşturulamadı, tekrar dene.", 500);
}
