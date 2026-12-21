import {
  TAKES_BUCKET,
  authMember,
  checkRoomPassword,
  cleanName,
  clipCharacters,
  db,
  getRoomClip,
  hashToken,
  jsonError,
  isRoomHost,
  jsonOk,
  loadRoom,
  newToken,
} from "@/lib/rooms-server";
import type { Clip } from "@/lib/types";

type Ctx = { params: Promise<{ code: string; action: string }> };

const MAX_TAKE_BYTES = 5 * 1024 * 1024;

function extensionFor(mime: string) {
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

// Klipteki tüm roller alınıp oda sahibi de bir rol seçtiyse dublajı otomatik başlat.
async function startIfAllRolesTaken(roomId: string, clip: Clip) {
  const { data } = await db()
    .from("dub_room_members")
    .select("characters")
    .eq("room_id", roomId)
    .order("joined_at");
  const members = (data ?? []) as { characters: string[] }[];
  const covered = new Set(members.flatMap((m) => m.characters));
  const allRolesTaken = clipCharacters(clip).every((c) => covered.has(c));
  if (!allRolesTaken || !members[0] || members[0].characters.length === 0) return;
  await db().from("dub_room_members").update({ ready: false }).eq("room_id", roomId);
  await db()
    .from("dub_rooms")
    .update({ started_at: new Date().toISOString(), merged_at: null })
    .eq("id", roomId)
    .is("started_at", null);
}

export async function POST(request: Request, { params }: Ctx) {
  const { code, action } = await params;
  const room = await loadRoom(code);
  if (!room) return jsonError("Oda bulunamadı veya süresi doldu.", 404);

  if (action === "join") {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const name = cleanName(body?.name);
    if (!name) return jsonError("1–24 karakterlik bir isim yaz.", 400);
    if (room.started_at) return jsonError("Bu oda dublaja başladı, artık katılınamıyor.", 409);
    const check = await checkRoomPassword(room, body?.password);
    if (check === "locked") return jsonError("Çok fazla hatalı deneme. Birkaç dakika sonra tekrar dene.", 429);
    if (check === "wrong") return jsonError("Şifre yanlış.", 403);
    const token = newToken();
    const { error } = await db().rpc("dub_join_room", {
      p_room: room.id,
      p_token_hash: hashToken(token),
      p_name: name,
    });
    if (error) {
      return error.message.includes("room_full")
        ? jsonError(`Oda dolu. En fazla ${room.max_members} kişi katılabilir.`, 409)
        : jsonError("Odaya katılınamadı.", 500);
    }
    return jsonOk({ token });
  }

  const member = await authMember(request, room);
  if (!member) return jsonError("Bu odaya katılmadın.", 401);
  if (action === "clip") {
    if (room.clip_id) return jsonError("Bu odanın klibi zaten seçildi.", 409);
    if (!(await isRoomHost(room, member))) return jsonError("Klibi yalnızca oda sahibi seçebilir.", 403);
    const body = (await request.json().catch(() => null)) as { clipId?: unknown } | null;
    if (typeof body?.clipId !== "string" || body.clipId.length > 120) return jsonError("Geçersiz klip.", 400);
    const picked = await getRoomClip(body.clipId);
    if (!picked || picked.lines.length === 0) return jsonError("Bu klip seçilemiyor.", 404);
    const { error } = await db().from("dub_rooms").update({ clip_id: picked.id }).eq("id", room.id).is("clip_id", null);
    if (error) return jsonError("Klip seçilemedi.", 500);
    return jsonOk({ ok: true });
  }

  if (!room.clip_id) return jsonError("Önce klip seçilmeli.", 409);
  const clip = await getRoomClip(room.clip_id);
  if (!clip) return jsonError("Klip bulunamadı.", 404);

  if (action === "characters") {
    if (room.started_at) return jsonError("Dublaj başladı, roller değiştirilemez.", 409);
    const body = (await request.json().catch(() => null)) as { characters?: unknown } | null;
    const allowed = clipCharacters(clip);
    const requested = body?.characters;
    if (
      !Array.isArray(requested) ||
      requested.length > allowed.length ||
      !requested.every((c) => typeof c === "string" && allowed.includes(c))
    ) {
      return jsonError("Geçersiz karakter seçimi.", 400);
    }
    const characters = [...new Set(requested as string[])];
    if (characters.length === 0) {
      const { error } = await db()
        .from("dub_room_members")
        .update({ characters: [], ready: false })
        .eq("id", member.id);
      if (error) return jsonError("Karakter seçilemedi.", 500);
    } else {
      const { data, error } = await db().rpc("dub_claim_characters", {
        p_member: member.id,
        p_characters: characters,
      });
      if (error) return jsonError("Karakter seçilemedi.", 500);
      if (!data) return jsonError("Seçtiğin karakterlerden biri başkası tarafından alındı.", 409);
    }

    const ownLineIds = clip.lines.filter((l) => characters.includes(l.character)).map((l) => l.id);
    const { data: stale } = await db().from("dub_room_takes").select("id,storage_path,line_id").eq("member_id", member.id);
    const removable = ((stale ?? []) as { id: string; storage_path: string; line_id: string }[]).filter(
      (t) => !ownLineIds.includes(t.line_id),
    );
    if (removable.length) {
      await db().from("dub_room_takes").delete().in("id", removable.map((t) => t.id));
      await db().storage.from(TAKES_BUCKET).remove(removable.map((t) => t.storage_path));
    }
    await startIfAllRolesTaken(room.id, clip);
    return jsonOk({ ok: true });
  }

  if (action === "start") {
    if (room.started_at) return jsonOk({ ok: true });
    if (!(await isRoomHost(room, member))) return jsonError("Dublajı yalnızca oda sahibi başlatabilir.", 403);
    const { data: members } = await db()
      .from("dub_room_members")
      .select("characters")
      .eq("room_id", room.id)
      .order("joined_at")
      .limit(1);
    const host = ((members ?? []) as { characters: string[] }[])[0];
    if (!host || host.characters.length === 0) {
      return jsonError("Başlamadan önce sen de bir rol seçmelisin.", 409);
    }
    await db().from("dub_room_members").update({ ready: false }).eq("room_id", room.id);
    const { error } = await db()
      .from("dub_rooms")
      .update({ started_at: new Date().toISOString(), merged_at: null })
      .eq("id", room.id)
      .is("started_at", null);
    if (error) return jsonError("Dublaj başlatılamadı.", 500);
    return jsonOk({ ok: true });
  }

  if (action === "merge") {
    if (!room.started_at) return jsonError("Dublaj henüz başlamadı.", 409);
    if (!(await isRoomHost(room, member))) return jsonError("Birleştirmeyi yalnızca oda sahibi başlatabilir.", 403);
    const { data: members } = await db().from("dub_room_members").select("ready").eq("room_id", room.id);
    if (!((members ?? []) as { ready: boolean }[]).every((m) => m.ready)) {
      return jsonError("Herkes hazır olunca birleştirebilirsin.", 409);
    }
    await db().from("dub_rooms").update({ merged_at: new Date().toISOString() }).eq("id", room.id);
    return jsonOk({ ok: true });
  }

  if (!room.started_at) return jsonError("Dublaj henüz başlamadı.", 409);

  if (action === "take") {
    const form = await request.formData().catch(() => null);
    const lineId = form?.get("lineId");
    const audio = form?.get("audio");
    if (typeof lineId !== "string" || !(audio instanceof Blob)) return jsonError("Geçersiz kayıt.", 400);
    const line = clip.lines.find((l) => l.id === lineId);
    if (!line || !member.characters.includes(line.character)) return jsonError("Bu replik sana ait değil.", 403);
    if (audio.size === 0 || audio.size > MAX_TAKE_BYTES) return jsonError("Kayıt boyutu geçersiz (en fazla 5 MB).", 400);
    const mime = audio.type || "audio/webm";
    if (!mime.startsWith("audio/")) return jsonError("Yalnızca ses dosyası yüklenebilir.", 400);

    const path = `${room.id}/${member.id}/${line.id}-${Date.now()}.${extensionFor(mime)}`;
    const upload = await db()
      .storage.from(TAKES_BUCKET)
      .upload(path, Buffer.from(await audio.arrayBuffer()), { contentType: mime });
    if (upload.error) return jsonError("Kayıt yüklenemedi.", 500);

    const { data: previous } = await db()
      .from("dub_room_takes")
      .select("storage_path")
      .eq("room_id", room.id)
      .eq("line_id", line.id)
      .maybeSingle();
    const { error } = await db()
      .from("dub_room_takes")
      .upsert(
        { room_id: room.id, member_id: member.id, line_id: line.id, start_offset: line.start, storage_path: path, mime_type: mime },
        { onConflict: "room_id,line_id" },
      );
    if (error) {
      await db().storage.from(TAKES_BUCKET).remove([path]);
      return jsonError("Kayıt kaydedilemedi.", 500);
    }
    const oldPath = (previous as { storage_path: string } | null)?.storage_path;
    if (oldPath) await db().storage.from(TAKES_BUCKET).remove([oldPath]);
    await db().from("dub_room_members").update({ ready: false }).eq("id", member.id);
    return jsonOk({ ok: true });
  }

  if (action === "ready") {
    const body = (await request.json().catch(() => null)) as { ready?: unknown } | null;
    if (typeof body?.ready !== "boolean") return jsonError("Geçersiz istek.", 400);
    if (body.ready) {
      if (member.characters.length === 0) return jsonError("Önce karakter seç.", 400);
      const ownLineIds = clip.lines.filter((l) => member.characters.includes(l.character)).map((l) => l.id);
      if (ownLineIds.length > 0) {
        const { data } = await db().from("dub_room_takes").select("line_id").eq("member_id", member.id);
        const have = new Set(((data ?? []) as { line_id: string }[]).map((t) => t.line_id));
        if (!ownLineIds.every((id) => have.has(id))) return jsonError("Önce tüm repliklerini kaydet.", 400);
      }
    }
    await db().from("dub_room_members").update({ ready: body.ready }).eq("id", member.id);
    if (!body.ready && room.merged_at) await db().from("dub_rooms").update({ merged_at: null }).eq("id", room.id);
    return jsonOk({ ok: true });
  }

  return jsonError("Bilinmeyen işlem.", 404);
}

export async function GET(request: Request, { params }: Ctx) {
  const { code, action } = await params;
  if (action !== "takes") return jsonError("Bilinmeyen işlem.", 404);
  const room = await loadRoom(code);
  if (!room) return jsonError("Oda bulunamadı veya süresi doldu.", 404);
  const member = await authMember(request, room);
  if (!member) return jsonError("Bu odaya katılmadın.", 401);

  const { data } = await db()
    .from("dub_room_takes")
    .select("line_id,start_offset,storage_path,mime_type")
    .eq("room_id", room.id);
  const rows = (data ?? []) as { line_id: string; start_offset: number; storage_path: string; mime_type: string }[];
  if (rows.length === 0) return jsonOk({ takes: [] });
  const signed = await db()
    .storage.from(TAKES_BUCKET)
    .createSignedUrls(rows.map((r) => r.storage_path), 600);
  if (signed.error) return jsonError("Kayıtlar alınamadı.", 500);
  const urls = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
  return jsonOk({
    takes: rows
      .map((r) => ({ lineId: r.line_id, offset: r.start_offset, mimeType: r.mime_type, url: urls.get(r.storage_path) }))
      .filter((t) => t.url),
  });
}
