"use client";

import useSWR from "swr";
import type { Clip } from "../types";

export const CATALOG_KEY = "/api/catalog/import";

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Katalog yüklenemedi.");
  return (await res.json()) as { clips: Clip[]; requiresToken: boolean };
};

export function useCatalogClips(enabled = true) {
  const { data, isLoading, mutate } = useSWR(enabled ? CATALOG_KEY : null, fetcher, {
    revalidateOnFocus: false,
  });
  return { clips: data?.clips ?? [], requiresToken: data?.requiresToken ?? false, isLoading, mutate };
}
