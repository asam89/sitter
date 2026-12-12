import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { sitterSharePath, VISIBLE_TO_PARENTS } from "@/lib/public-sitter";
import { PUBLIC_PATHS, SITE_URL } from "@/lib/site";

// Sitters come and go, so this is built per request, never at deploy time.
export const dynamic = "force-dynamic";

const PRIORITY: Record<string, number> = {
  "/": 1,
  "/sitters": 0.9,
  "/team": 0.8,
  "/policies": 0.6,
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = new Date();
  // Only sitters who haven't opted out of public search.
  const sitters = await prisma.sitterProfile.findMany({
    where: { ...VISIBLE_TO_PARENTS, publicSearch: true },
    select: { id: true, updatedAt: true },
  });
  return [
    ...PUBLIC_PATHS.map((path) => ({
      url: `${SITE_URL}${path}`,
      lastModified,
      changeFrequency:
        path === "/sitters"
          ? ("daily" as const)
          : path === "/"
            ? ("weekly" as const)
            : ("monthly" as const),
      priority: PRIORITY[path] ?? 0.4,
    })),
    ...sitters.map((s) => ({
      url: `${SITE_URL}${sitterSharePath(s.id)}`,
      lastModified: s.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
