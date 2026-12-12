export const SITE_URL = (
  process.env.NEXTAUTH_URL?.startsWith("https://")
    ? process.env.NEXTAUTH_URL
    : "https://riaya.ca"
).replace(/\/$/, "");

export const SITE_NAME = "Ri'aya Babysitters";
export const SITE_TAGLINE = "Trusted care, from within your community";
export const SITE_DESCRIPTION =
  "Ri'aya connects families with trusted babysitters from their own community. Every sitter is interviewed by our team and holds a current vulnerable-sector check.";
export const OG_IMAGE_PATH = "/brand/og-image.png";

// Public, indexable routes. Everything under /admin, /parent, /sitter,
// /bookings and /api is account-specific and stays out of search.
export const PUBLIC_PATHS = ["/", "/sitters", "/team", "/policies", "/signup", "/login", "/newsletter"];
