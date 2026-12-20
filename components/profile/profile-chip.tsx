"use client";

import { openProfileEditor, useProfile } from "@/lib/profile";
import { Avatar } from "./profile-gate";

export function ProfileChip() {
  const profile = useProfile();
  if (!profile) return null;
  return (
    <button
      type="button"
      onClick={openProfileEditor}
      className="flex h-10 max-w-40 items-center gap-2 rounded-full border border-border bg-card py-1 pr-3 pl-1 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Avatar name={profile.name} color={profile.color} className="size-8 text-xs" />
      <span className="truncate">{profile.name}</span>
      <span className="sr-only">Profilini düzenle</span>
    </button>
  );
}
