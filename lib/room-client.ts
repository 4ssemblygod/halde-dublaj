"use client";

import useSWR from "swr";

export interface RoomMember {
  id: string;
  name: string;
  characters: string[];
  ready: boolean;
  me: boolean;
}

export interface RoomState {
  code: string;
  clipId: string | null;
  isHost: boolean;
  hasPassword: boolean;
  memberCount: number;
  maxMembers: number;
  started: boolean;
  merged: boolean;
  me: string | null;
  members: RoomMember[];
  takeLineIds: string[];
}

export interface RemoteTake {
  lineId: string;
  offset: number;
  mimeType: string;
  url: string;
}

const storageKey = (code: string) => `halde-oda-${code}`;
const tokenListeners = new Set<() => void>();

function notifyTokenChange() {
  for (const listener of tokenListeners) listener();
}

export function subscribeToken(listener: () => void) {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function getToken(code: string) {
  try {
    return localStorage.getItem(storageKey(code));
  } catch {
    return null;
  }
}

export function saveToken(code: string, token: string) {
  try {
    localStorage.setItem(storageKey(code), token);
  } catch {}
  notifyTokenChange();
}

export function clearToken(code: string) {
  try {
    localStorage.removeItem(storageKey(code));
  } catch {}
  notifyTokenChange();
}

export async function roomRequest<T = unknown>(
  path: string,
  token: string | null,
  init?: { method?: string; json?: unknown; form?: FormData },
): Promise<T> {
  const response = await fetch(`/api/rooms${path}`, {
    method: init?.method ?? (init?.json || init?.form ? "POST" : "GET"),
    headers: {
      ...(token ? { "x-room-token": token } : {}),
      ...(init?.json ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.form ?? (init?.json ? JSON.stringify(init.json) : undefined),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    const error = new Error(data.error ?? "İstek başarısız.") as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  return data;
}

export function useRoomState(
  code: string,
  token: string | null | undefined,
  onUnauthorized?: () => void,
) {
  return useSWR<RoomState, Error & { status?: number }>(
    token === undefined ? null : ["room", code, token],
    async () => {
      try {
        return await roomRequest<RoomState>(`/${code}`, token ?? null);
      } catch (error) {
        if ((error as { status?: number }).status === 401) onUnauthorized?.();
        throw error;
      }
    },
    { refreshInterval: 1500, keepPreviousData: true, shouldRetryOnError: false },
  );
}
