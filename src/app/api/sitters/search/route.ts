import { NextResponse } from "next/server";
import { getBusinessSettings } from "@/lib/settings";
import { searchAllowed } from "@/lib/rate-limit";
import { logSearch, parseSearch, searchSitters } from "@/lib/sitter-search";

export const dynamic = "force-dynamic";

// GET /api/sitters/search?postal=M1B&date=2026-12-18&start=18:00&end=22:00&children=2&ages=2-5
// The same results as /sitters, as JSON. Times are Toronto local.
export async function GET(req: Request) {
  if (!searchAllowed(req.headers)) {
    return NextResponse.json(
      { error: "Too many searches. Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }
  const raw = Object.fromEntries(new URL(req.url).searchParams);
  const { filters, errors } = parseSearch(raw, await getBusinessSettings());
  if (errors.length > 0) {
    return NextResponse.json({ error: errors.join(" ") }, { status: 400 });
  }
  const result = await searchSitters(filters);
  await logSearch(filters, result.free.length, req.headers.get("user-agent"));
  return NextResponse.json(result, {
    // Short enough that a sitter who opts out is gone well within 5 minutes.
    headers: { "Cache-Control": "public, max-age=60" },
  });
}
