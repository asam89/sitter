# Public sitter search

`/sitters` lets anyone see who is free, near where, and for how much. An
account is needed only to send a request. Code: `src/lib/sitter-search.ts`
(search), `src/lib/areas.ts` (places), `src/lib/request-prefill.ts` (carrying
the search through sign-up). `GET /api/sitters/search` returns the same results.

## Who appears

Listed, not suspended, not paused (`VISIBLE_TO_PARENTS`), and `publicSearch`
on. Nothing is cached on the page, so opting out or pausing takes effect at
once; the JSON endpoint may be a minute behind.

- **Public search off:** gone from `/sitters` and the sitemap, profile marked
  noindex. Signed-in parents still see her, and her profile link still works.
- **Paused:** hidden from every parent-facing list and request alert, can't be
  booked. Existing bookings are untouched.

Sitters control this under "Where families find you"; Admin has the same form
on the sitter's roster page.

## What "free" means

One open block covers the whole session and no live booking overlaps it: the
same rule `createBooking` enforces, so "Request this sitter" always leads to a
bookable block. If the block goes while the family is signing up, they land on
the open request form with their details filled in.

Order: nearest, then best rated. A calendar untouched for 30 days
(`availabilityUpdatedAt`) goes last.

## Prices

All-in for the number of children: the sitter's rate with Ri'aya's percentage
folded in, plus the hourly extra-child fee. The session total comes from
`computePrice`, the function checkout uses. Ri'aya's share is never shown.

## Places

Postal codes are cut to their first three characters before anything is stored
or put in a link. `homeFsa` is never sent to the browser. Distances are between
area centres. A sitter without `homeFsa` still appears, after those whose
distance is known. Data: GeoNames, CC BY 4.0 (`src/lib/data/fsa-ontario.json`,
Ontario L/M/N codes).

## Privacy

Signed-out visitors and search engines get first name and last initial, no age
(some sitters are teenagers), no reviewer names, and a bio with emails, phone
numbers and the surname removed. The photo shows only if she allows it.

## Search demand

`SearchLog` keeps the resolved area, time, number of children and result count:
never what was typed, or by whom. Admin sees it at `/admin/search-demand`. Bots
aren't logged. Searches are limited to 60 a minute per visitor.

## Not built yet

Area landing pages (`/sitters/scarborough`), per-area availability alerts,
response-time badges, saved searches, analytics events.
