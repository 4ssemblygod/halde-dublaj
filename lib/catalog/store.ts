import type { Clip } from "../types";
import { canonicalKey } from "./normalize";

// Process-local catalog. It survives across requests on a warm server but not
// across deployments or instances; swap for a database to make imports durable.
const globalStore = globalThis as unknown as { __haldeCatalog?: Map<string, Clip> };
const catalog = (globalStore.__haldeCatalog ??= new Map<string, Clip>());

export function listCatalog() {
  return [...catalog.values()].reverse();
}

export function hasCatalogKey(key: string) {
  return catalog.has(key);
}

export function hasSourceUrl(url: string) {
  const key = canonicalKey(url);
  for (const clip of catalog.values()) if (clip.sourceUrl && canonicalKey(clip.sourceUrl) === key) return true;
  return false;
}

export function addToCatalog(key: string, clip: Clip) {
  if (catalog.has(key)) return false;
  catalog.set(key, clip);
  return true;
}
