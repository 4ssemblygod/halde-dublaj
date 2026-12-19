import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const HTML_ENTITIES = new Map([
  ["amp", "&"], ["quot", '"'], ["apos", "'"], ["lt", "<"], ["gt", ">"],
  ["nbsp", " "], ["ouml", "ö"], ["Ouml", "Ö"], ["uuml", "ü"], ["Uuml", "Ü"],
  ["ccedil", "ç"], ["Ccedil", "Ç"], ["scedil", "ş"], ["Scedil", "Ş"],
  ["gbreve", "ğ"], ["Gbreve", "Ğ"], ["Idot", "İ"], ["inodot", "ı"],
]);

export function decodeTurkishText(input) {
  if (typeof input !== "string") return input;
  const entitiesDecoded = input.replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (entity, name) => {
    if (name[0] === "#") {
      const code = name[1]?.toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return HTML_ENTITIES.get(name) ?? entity;
  });
  return entitiesDecoded.replace(/(?:Ã.|Â.|â..|Å.|Ä.)+/g, (sequence) => {
    const repaired = Buffer.from(sequence, "latin1").toString("utf8");
    return repaired.includes("\uFFFD") ? sequence : repaired;
  });
}

function decodeValues(value) {
  if (typeof value === "string") return decodeTurkishText(value);
  if (Array.isArray(value)) return value.map(decodeValues);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decodeValues(item)]));
  return value;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
const [inputPath] = process.argv.slice(2);
const token = process.env.CATALOG_IMPORT_TOKEN;
const baseUrl = process.env.CATALOG_IMPORT_URL ?? "http://localhost:3000/api/catalog/import";
if (!inputPath || !token) {
  console.error("Kullanım: CATALOG_IMPORT_TOKEN=... node scripts/import-dublasana.mjs <clips.json>");
  process.exit(1);
}

const source = JSON.parse(await readFile(inputPath, "utf8"));
const response = await fetch(baseUrl, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  body: JSON.stringify(decodeValues(source)),
});
const result = await response.json().catch(() => ({}));
if (!response.ok) {
  console.error(result.error ?? `İçe aktarma başarısız: HTTP ${response.status}`);
  process.exit(1);
}
console.log(`${result.imported} klip içe aktarıldı.`);
}
