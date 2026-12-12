import type { Prisma } from "@prisma/client";
import { SITE_URL } from "@/lib/site";

// Who parents may be shown: listed, not suspended, and not on a break. Every
// parent-facing list of sitters starts from this.
export const VISIBLE_TO_PARENTS = {
  isListed: true,
  listingPaused: false,
  user: { suspended: false },
} satisfies Prisma.SitterProfileWhereInput;

// A sitter's profile link works while she is visible to parents. Whether it
// also appears in public search and search engines is her own choice
// (publicSearch).
export function isShareable(sp: {
  isListed: boolean;
  listingPaused: boolean;
  user: { suspended: boolean };
}): boolean {
  return sp.isListed && !sp.listingPaused && !sp.user.suspended;
}

export function sitterSharePath(profileId: string): string {
  return `/sitters/${profileId}`;
}

export function sitterShareUrl(profileId: string): string {
  return `${SITE_URL}${sitterSharePath(profileId)}`;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

// First name and last initial, for anyone who isn't signed in: "Mariam L."
export function publicName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

// Sitters write their own bios; keep contact details (and her surname) out of
// what the public and search engines see.
export function publicText(text: string, name: string): string {
  let out = text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "")
    .replace(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, "");
  const parts = name.trim().split(/\s+/);
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  if (last.length > 1) {
    const escaped = last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const first = parts[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(
      new RegExp(`\\b${first}\\s+(?:\\S+\\s+)?${escaped}(?![\\p{L}])`, "giu"),
      publicName(name),
    );
  }
  return out.trim();
}
