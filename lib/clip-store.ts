"use client";

import { useSyncExternalStore } from "react";
import { useCatalogClips } from "./catalog/client";
import { getSampleClip } from "./clips";
import type { Clip, DubResult } from "./types";

// Session-scoped store: uploaded clips and finished dubs live as object URLs
// in this tab until a storage backend (e.g. Blob + Postgres) is connected.
let userClips: Clip[] = [];
let dubs: DubResult[] = [];
const EMPTY_CLIPS: Clip[] = [];
const EMPTY_DUBS: DubResult[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function addUserClip(clip: Clip) {
  userClips = [clip, ...userClips];
  emit();
}

export function updateUserClip(id: string, patch: Partial<Clip>) {
  userClips = userClips.map((clip) => (clip.id === id ? { ...clip, ...patch } : clip));
  emit();
}

export function addDub(dub: DubResult) {
  dubs = [dub, ...dubs];
  emit();
}

export function useUserClips() {
  return useSyncExternalStore(
    subscribe,
    () => userClips,
    () => EMPTY_CLIPS,
  );
}

export function useDubs() {
  return useSyncExternalStore(
    subscribe,
    () => dubs,
    () => EMPTY_DUBS,
  );
}

export function useClip(id: string) {
  return useClipLookup(id).clip;
}

/** Resolves a clip from samples, this session's uploads, or the imported catalog. */
export function useClipLookup(id: string) {
  const clips = useUserClips();
  const local = getSampleClip(id) ?? clips.find((clip) => clip.id === id);
  const catalog = useCatalogClips(!local);
  return {
    clip: local ?? catalog.clips.find((clip) => clip.id === id),
    loading: !local && catalog.isLoading,
  };
}
