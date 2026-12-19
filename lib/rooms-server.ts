import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { getCatalogClips } from "@/lib/catalog-server";
import { getSampleClip } from "@/lib/clips";
import type { Clip } from "@/lib/types";

export interface RoomRow {
  id: string;
  code: string;
  clip_id: string | null;
  password_hash: string | null;
  password_salt: string | null;
  failed_attempts: number;
  locked_until: string | null;
  max_members: number;
  expires_at: string;
}

export interface MemberRow {
  id: string;
  room_id: string;
  name: string;
  characters: string[];
  ready: boolean;
}

export const TAKES_BUCKET = "dub-takes";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 5;

let client: SupabaseClient | null = null;

export function db() {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase sunucu yapılandırması eksik.");
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export function jsonOk(body: unknown) {
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

export async function getRoomClip(clipId: string): Promise<Clip | null> {
  const sample = getSampleClip(clipId);
  if (sample) return sample;
  return (await getCatalogClips()).find((clip) => clip.id === clipId) ?? null;
}

export function clipCharacters(clip: Clip) {
  return [...new Set(clip.lines.map((line) => line.character))];
}

export function newRoomCode() {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

export function newToken() {
  return randomBytes(24).toString("base64url");
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return { hash: hash.toString("hex"), salt: salt.toString("hex") };
}

async function verifyPassword(password: string, hashHex: string, saltHex: string) {
  const expected = Buffer.from(hashHex, "hex");
  const actual = await derive(password, Buffer.from(saltHex, "hex"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function cleanName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= 24 ? name : null;
}

export function cleanPassword(value: unknown) {
  if (value === undefined || value === null || value === "") return { ok: true as const, value: null };
  if (typeof value !== "string" || value.length < 4 || value.length > 64) return { ok: false as const };
  return { ok: true as const, value };
}

export async function loadRoom(code: string): Promise<RoomRow | null> {
  const normalized = code.toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(normalized)) return null;
  const { data } = await db().from("dub_rooms").select("*").eq("code", normalized).maybeSingle();
  if (!data) return null;
  const room = data as RoomRow;
  return new Date(room.expires_at).getTime() > Date.now() ? room : null;
}

export async function authMember(request: Request, room: RoomRow): Promise<MemberRow | null> {
  const token = request.headers.get("x-room-token");
  if (!token || token.length > 100) return null;
  const { data } = await db()
    .from("dub_room_members")
    .select("id,room_id,name,characters,ready")
    .eq("room_id", room.id)
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  return (data as MemberRow | null) ?? null;
}

export async function isRoomHost(room: RoomRow, member: MemberRow) {
  const { data } = await db()
    .from("dub_room_members")
    .select("id")
    .eq("room_id", room.id)
    .order("joined_at")
    .limit(1)
    .maybeSingle();
  return (data as { id: string } | null)?.id === member.id;
}

export async function checkRoomPassword(room: RoomRow, password: unknown): Promise<"ok" | "locked" | "wrong"> {
  if (!room.password_hash || !room.password_salt) return "ok";
  if (room.locked_until && new Date(room.locked_until).getTime() > Date.now()) return "locked";
  const valid =
    typeof password === "string" &&
    password.length <= 64 &&
    (await verifyPassword(password, room.password_hash, room.password_salt));
  if (valid) {
    if (room.failed_attempts > 0) await db().from("dub_rooms").update({ failed_attempts: 0 }).eq("id", room.id);
    return "ok";
  }
  const attempts = room.failed_attempts + 1;
  const lock = attempts >= MAX_FAILED_ATTEMPTS;
  await db()
    .from("dub_rooms")
    .update({
      failed_attempts: lock ? 0 : attempts,
      locked_until: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null,
    })
    .eq("id", room.id);
  return "wrong";
}

export async function buildRoomState(room: RoomRow, member: MemberRow | null) {
  const [membersResult, takesResult] = await Promise.all([
    db().from("dub_room_members").select("id,name,characters,ready,joined_at").eq("room_id", room.id).order("joined_at"),
    db().from("dub_room_takes").select("line_id").eq("room_id", room.id),
  ]);
  const members = (membersResult.data ?? []) as (MemberRow & { joined_at: string })[];
  const takeLineIds = ((takesResult.data ?? []) as { line_id: string }[]).map((take) => take.line_id);
  return {
    code: room.code,
    clipId: room.clip_id,
    hasPassword: Boolean(room.password_hash),
    maxMembers: room.max_members,
    memberCount: members.length,
    me: member?.id ?? null,
    isHost: Boolean(member && members[0]?.id === member.id),
    members: member
      ? members.map((m) => ({ id: m.id, name: m.name, characters: m.characters, ready: m.ready, me: m.id === member.id }))
      : [],
    takeLineIds: member ? takeLineIds : [],
  };
}
