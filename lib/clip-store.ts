"use client";

import { useSyncExternalStore } from "react";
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
  const clips = useUserClips();
  return getSampleClip(id) ?? clips.find((clip) => clip.id === id);
}
