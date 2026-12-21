// dublasana.com'un herkese açık "ortak klip kütüphanesi" (orijinal, dublajsız sahneler)
// listesini çekip data/clips.json olarak kaydeder.
// Kullanım: node scripts/import-dublasana.mjs [kaynak-url]
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const BASE = "https://dublasana.com";
const sourceUrl = process.argv[2] ?? `${BASE}/api/catalog`;
const outputPath = resolve(import.meta.dirname, "../data/clips.json");

const HTML_ENTITIES = new Map([
  ["amp", "&"], ["quot", '"'], ["apos", "'"], ["lt", "<"], ["gt", ">"],
  ["nbsp", " "], ["ouml", "ö"], ["Ouml", "Ö"], ["uuml", "ü"], ["Uuml", "Ü"],
  ["ccedil", "ç"], ["Ccedil", "Ç"], ["scedil", "ş"], ["Scedil", "Ş"],
  ["gbreve", "ğ"], ["Gbreve", "Ğ"], ["Idot", "İ"], ["inodot", "ı"],
]);

function decodeText(input) {
  if (typeof input !== "string") return input;
  return input
    .replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (entity, name) => {
      if (name[0] === "#") {
        const code = name[1]?.toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
        return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
      }
      return HTML_ENTITIES.get(name) ?? entity;
    })
    .replace(/(?:Ã.|Â.|â..|Å.|Ä.)+/g, (sequence) => {
      const repaired = Buffer.from(sequence, "latin1").toString("utf8");
      return repaired.includes("\uFFFD") ? sequence : repaired;
    });
}

function cleanTitle(scene) {
  const raw = decodeText(scene.title ?? "").replace(/\s+/g, " ").trim();
  const usable = raw.length >= 2 && raw.length <= 120 && !/^[\d\s()._-]+$/.test(raw) && !/^download(\s*\(\d+\))?$/i.test(raw) && !/^[a-z0-9]{15,}$/i.test(raw);
  if (usable) return raw;
  const firstLine = scene.lines?.find((line) => line.text?.trim())?.text ?? "";
  const fallback = decodeText(firstLine).replace(/\s+/g, " ").trim().slice(0, 60);
  return fallback.length >= 2 ? fallback : "İsimsiz sahne";
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

function toRecord(scene) {
  const duration = round(Number(scene.duration));
  if (!scene?.id || !scene.video) return null;
  if (!Number.isFinite(duration) || duration <= 0 || duration > 7200) return null;
  const characters = Array.isArray(scene.characters) ? scene.characters : [];
  const names = new Map(characters.map((character, index) => [character.id, decodeText(character.name)?.trim() || `Karakter ${index + 1}`]));
  const lines = (Array.isArray(scene.lines) ? scene.lines : [])
    .map((line, index) => {
      const start = round(Math.max(0, Number(line.start)));
      const end = round(Math.min(duration, Number(line.end)));
      const text = decodeText(line.text ?? "").replace(/\s+/g, " ").trim();
      if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
      return {
        id: typeof line.id === "string" && line.id ? line.id.slice(0, 40) : `auto-${index}`,
        character: names.get(line.character) ?? "Anlatıcı",
        start,
        end,
        text: text.slice(0, 2000),
      };
    })
    .filter(Boolean);
  if (lines.length === 0) return null;
  // The source site lists its cast from scene.characters, including characters whose lines were removed.
  const cast = [...names.values()];
  for (const line of lines) {
    if (!cast.includes(line.character)) cast.push(line.character);
  }
  return {
    id: scene.id,
    title: cleanTitle({ ...scene, lines }),
    duration,
    creator: decodeText(scene.creator ?? "").trim().slice(0, 80),
    videoUrl: `${BASE}${scene.video}`,
    coverUrl: `${BASE}/api/catalog/${scene.id}/thumbnail`,
    sourceUrl: `${BASE}/`,
    characters: cast,
    lines,
  };
}

const response = await fetch(sourceUrl, { headers: { Accept: "application/json" } });
if (!response.ok) {
  console.error(`Kaynak alınamadı: HTTP ${response.status}`);
  process.exit(1);
}
const payload = await response.json();
const scenes = Array.isArray(payload) ? payload : [];
const seen = new Set();
const records = [];
for (const scene of scenes) {
  if (scene?.status && scene.status !== "ready") continue;
  const record = toRecord(scene);
  if (!record || seen.has(record.id)) continue;
  if (!record.videoUrl.startsWith(`${BASE}/api/catalog/`)) continue;
  seen.add(record.id);
  records.push(record);
}

await writeFile(outputPath, JSON.stringify({ source: `${BASE}/api/catalog`, generatedAt: new Date().toISOString(), records }, null, 1));
console.log(`${records.length} orijinal sahne kaydedildi: ${outputPath}`);
