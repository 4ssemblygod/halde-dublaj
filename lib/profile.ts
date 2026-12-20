"use client";

import { useMemo, useSyncExternalStore } from "react";

export interface Profile {
  name: string;
  color: string;
}

export const AVATAR_COLORS = ["#e11d48", "#f59e0b", "#10b981", "#0ea5e9", "#8b5cf6", "#ec4899"] as const;

const KEY = "halde-profil";
const EDIT_EVENT = "halde:profil-duzenle";
const listeners = new Set<() => void>();

function readRaw() {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function saveProfile(profile: Profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {}
  listeners.forEach((listener) => listener());
}

export function openProfileEditor() {
  window.dispatchEvent(new Event(EDIT_EVENT));
}

export function onProfileEditorRequest(handler: () => void) {
  window.addEventListener(EDIT_EVENT, handler);
  return () => window.removeEventListener(EDIT_EVENT, handler);
}

/** `undefined` while loading on the server/first paint, `null` when no profile exists yet. */
export function useProfile(): Profile | null | undefined {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "loading");
  return useMemo(() => {
    if (raw === "loading") return undefined;
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as Partial<Profile>;
      return typeof value.name === "string" && value.name.trim()
        ? { name: value.name, color: typeof value.color === "string" ? value.color : AVATAR_COLORS[0] }
        : null;
    } catch {
      return null;
    }
  }, [raw]);
}

export function initials(name: string) {
  return name.trim().slice(0, 2).toLocaleUpperCase("tr");
}
