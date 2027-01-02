import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/parent",
          // Exact page and its children only: a bare "/sitter" would also
          // block the public /sitters pages.
          "/sitter$",
          "/sitter/",
          "/bookings",
          "/api",
          "/reset-password",
          "/forgot-password",
          "/unsubscribe",
          "/pay/",
          "/newsletter/confirm",
          "/care/",
          "/check-in/pass/",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
