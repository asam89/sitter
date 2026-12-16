// Public sitter search: who is free for a session, near a place, and what it
// would cost. Used by /sitters and GET /api/sitters/search.
//
// "Free" means one open block covers the whole session, because that is what a
// family can actually book, and no live booking overlaps it. Prices come from
// computePrice, the same function checkout uses, so the estimate is the bill.
// Nothing here returns a surname, contact detail, postal code or Ri'aya's fee.

import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/settings";
import {
  computePrice,
  effectiveRate,
  extraChildFeeFor,
  familyHourlyRate,
  isLastMinute,
} from "@/lib/pricing";
import { publicName, VISIBLE_TO_PARENTS } from "@/lib/public-sitter";
import {
  placeDistanceKm,
  placeForFsa,
  publicArea,
  resolvePlace,
  type Place,
} from "@/lib/areas";
import { resolveWindow } from "@/lib/slot-window";
import { sittersWithCurrentVsc } from "@/lib/screening";
import { param } from "@/lib/request-prefill";
import type { BusinessSettings } from "@prisma/client";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
export const MAX_SEARCH_HOURS = 12;
export const CALENDAR_DAYS = 28;
const STALE_DAYS = 30;

export type SearchFilters = {
  where: string;
  place: Place | null;
  start: Date | null;
  hours: number | null;
  children: number;
  ages: string;
  language: string;
  maxRate: number | null;
};

export type ParsedSearch = { filters: SearchFilters; errors: string[] };

type Raw = Record<string, string | string[] | undefined>;

// "2-5", "6 months to 4" or "3" → [youngest, oldest]. Null when there's no
// number to go on ("toilet trained"), and then nobody is ruled out by age.
export function ageRange(text: string | null): [number, number] | null {
  if (!text) return null;
  // "6 months" is a baby, not a 6-year-old: drop month counts before reading
  // ages in years (the month word below still makes the youngest 0).
  const years = text.replace(/\d+\s*(?:months?|mos?)\b/gi, " ");
  const nums = (years.match(/\d+/g) ?? []).map(Number).filter((n) => n <= 18);
  if (nums.length === 0) {
    // Only months given ("18 months"): a baby, up to that age in years.
    const months = (text.match(/(\d+)\s*(?:months?|mos?)\b/gi) ?? []).map((m) => parseInt(m, 10));
    return months.length ? [0, Math.max(1, Math.ceil(Math.max(...months) / 12))] : null;
  }
  const low = /month|infant|newborn|bab(?:y|ies)/i.test(text)
    ? 0
    : Math.min(...nums);
  return [low, Math.max(...nums)];
}

// Bad input never throws: it's reported and that filter is left out.
export function parseSearch(
  raw: Raw,
  settings: Pick<BusinessSettings, "minBookingHours">,
  now = new Date(),
): ParsedSearch {
  const errors: string[] = [];
  const where = param(raw, "postal").slice(0, 60);
  const place = where ? resolvePlace(where) : null;
  if (where && !place) {
    errors.push(
      "We don't recognise that area. Try the first three characters of your postal code, like M1B, or a city in the Greater Toronto Area.",
    );
  }

  let start: Date | null = null;
  let hours: number | null = null;
  const date = param(raw, "date");
  const from = param(raw, "start");
  const to = param(raw, "end");
  if (date || from || to) {
    const at = new Date(`${date}T${from}:00`);
    const endAt = new Date(`${date}T${to}:00`);
    const valid =
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      /^\d{2}:\d{2}$/.test(from) &&
      /^\d{2}:\d{2}$/.test(to) &&
      !Number.isNaN(at.getTime()) &&
      !Number.isNaN(endAt.getTime());
    if (!valid) {
      errors.push("Choose a date, a start time and an end time.");
    } else {
      // An end at or before the start is the next morning.
      if (endAt <= at) endAt.setDate(endAt.getDate() + 1);
      const h = (endAt.getTime() - at.getTime()) / HOUR_MS;
      if (at <= now) {
        errors.push("That time has already passed. Choose a later one.");
      } else if (
        !Number.isInteger(h) ||
        h < settings.minBookingHours ||
        h > MAX_SEARCH_HOURS
      ) {
        errors.push(
          `Sessions are whole hours, from ${settings.minBookingHours} to ${MAX_SEARCH_HOURS}.`,
        );
      } else {
        start = at;
        hours = h;
      }
    }
  }

  const children = Number(param(raw, "children") || 1);
  const maxRate = Number(param(raw, "maxRate") || 0);
  return {
    filters: {
      where,
      place,
      start,
      hours,
      children:
        Number.isInteger(children) && children >= 1 && children <= 10
          ? children
          : 1,
      ages: param(raw, "ages").slice(0, 40),
      language: param(raw, "language").slice(0, 40),
      maxRate: Number.isFinite(maxRate) && maxRate > 0 ? maxRate : null,
    },
    errors,
  };
}

export type Estimate = {
  total: number;
  hours: number;
  shortNotice: boolean;
  lateHours: boolean;
};

export type SitterCard = {
  id: string;
  name: string;
  area: string;
  hasPhoto: boolean;
  // Rounded, between neighbourhood centres. Null when either side is unknown,
  // a whole city was searched, or she shows her city only.
  distanceKm: number | null;
  hourly: number; // all-in, for this many children
  estimate: Estimate | null; // for the searched session
  agesCaredFor: string | null;
  languages: string | null;
  vulnerableSectorCheck: boolean;
  rating: number | null;
  reviewCount: number;
  nextOpen: string | null;
  // The open block to book when she's free for the whole session.
  slotId: string | null;
};

export type SearchResult = { free: SitterCard[]; others: SitterCard[] };

// The hourly price a family pays for this many children. A once-per-booking
// extra-child fee can't be spread over an hour, so it's only in the estimate.
export function allInHourly(
  rate: number,
  settings: BusinessSettings,
  children: number,
): number {
  const extra =
    settings.extraChildFeeUnit === "PER_HOUR"
      ? extraChildFeeFor(settings, children, 1)
      : 0;
  return familyHourlyRate(rate, settings) + extra;
}

export function estimateFor(
  rate: number,
  settings: BusinessSettings,
  start: Date,
  hours: number,
  children: number,
  now = new Date(),
): Estimate {
  const p = computePrice(
    rate,
    hours,
    isLastMinute(start, settings.lastMinuteThresholdHours, now),
    settings,
    start,
    children,
  );
  return {
    total: p.total,
    hours,
    shortNotice: p.rushFee > 0,
    lateHours: p.lateNightFee + p.overnightFee > 0,
  };
}

// The open block a family could book this session from, if any.
export function coveringSlot<T extends { startTime: Date; endTime: Date }>(
  slots: T[],
  start: Date,
  hours: number,
  minHours: number,
): T | null {
  return (
    slots.find((s) => resolveWindow(s, start.toISOString(), hours, minHours)) ??
    null
  );
}

// Blocks with enough time left to book, trimmed to whole hours still ahead.
export function bookableSlots<T extends { startTime: Date; endTime: Date }>(
  slots: T[],
  minHours: number,
  now: Date,
): T[] {
  return slots.filter(
    (s) =>
      s.startTime > now &&
      s.endTime.getTime() - s.startTime.getTime() >= minHours * HOUR_MS,
  );
}

// Live bookings can overlap an open block (a sitter who picked up a request,
// say), so open hours alone aren't enough to call her free.
export async function liveBookings(
  sitterUserIds: string[],
  now: Date,
): Promise<Map<string, { start: number; end: number }[]>> {
  const rows = await prisma.booking.findMany({
    where: {
      sitterId: { in: sitterUserIds },
      status: { in: ["REQUESTED", "APPROVED", "IN_PROGRESS"] },
      dateTime: { gt: new Date(now.getTime() - 2 * DAY_MS) },
    },
    select: { sitterId: true, dateTime: true, durationHours: true },
  });
  const out = new Map<string, { start: number; end: number }[]>();
  for (const b of rows) {
    const start = b.dateTime.getTime();
    const list = out.get(b.sitterId) ?? [];
    list.push({ start, end: start + b.durationHours * HOUR_MS });
    out.set(b.sitterId, list);
  }
  return out;
}

export function clashes(
  bookings: { start: number; end: number }[] | undefined,
  start: number,
  end: number,
): boolean {
  return (bookings ?? []).some((b) => b.start < end && b.end > start);
}

export async function searchSitters(
  f: SearchFilters,
  now = new Date(),
): Promise<SearchResult> {
  const [settings, sitters] = await Promise.all([
    getBusinessSettings(),
    prisma.sitterProfile.findMany({
      where: { ...VISIBLE_TO_PARENTS, publicSearch: true },
      orderBy: { vettedAt: "asc" },
      select: {
        id: true,
        userId: true,
        city: true,
        homeFsa: true,
        showNeighbourhood: true,
        serviceRadiusKm: true,
        photoPath: true,
        photoPublic: true,
        agesCaredFor: true,
        languages: true,
        baseRate: true,
        listedPayRate: true,
        availabilityUpdatedAt: true,
        user: { select: { name: true } },
        slots: {
          where: { status: "OPEN", startTime: { gt: now } },
          orderBy: { startTime: "asc" },
          select: { id: true, startTime: true, endTime: true },
        },
      },
    }),
  ]);
  const userIds = sitters.map((s) => s.userId);
  const [vsc, ratings, booked] = await Promise.all([
    sittersWithCurrentVsc(userIds),
    prisma.review.groupBy({
      by: ["subjectId"],
      where: { subjectId: { in: userIds } },
      _avg: { rating: true },
      _count: true,
    }),
    liveBookings(userIds, now),
  ]);
  const ratingOf = new Map(ratings.map((r) => [r.subjectId, r]));
  const wantedAges = ageRange(f.ages);
  const staleBefore = now.getTime() - STALE_DAYS * DAY_MS;

  const ranked: {
    card: SitterCard;
    free: boolean;
    distance: number;
    stale: boolean;
  }[] = [];
  for (const s of sitters) {
    const rate = effectiveRate(s);
    const hourly = allInHourly(rate, settings, f.children);
    if (f.maxRate !== null && hourly > f.maxRate) continue;
    if (
      f.language &&
      !(s.languages ?? "").toLowerCase().includes(f.language.toLowerCase())
    ) {
      continue;
    }
    const cares = ageRange(s.agesCaredFor);
    if (
      wantedAges &&
      cares &&
      (wantedAges[0] < cares[0] || wantedAges[1] > cares[1])
    ) {
      continue;
    }

    const home = s.homeFsa ? placeForFsa(s.homeFsa) : null;
    const distance = home && f.place ? placeDistanceKm(home, f.place) : null;
    const tooFar = distance !== null && distance > s.serviceRadiusKm;
    const clash = booked.get(s.userId);
    const slots = bookableSlots(s.slots, settings.minBookingHours, now).filter(
      (x) => !clashes(clash, x.startTime.getTime(), x.endTime.getTime()),
    );
    let slotId: string | null = null;
    if (f.start && f.hours) {
      const from = f.start.getTime();
      // Checked against every open block: a booking elsewhere in a long block
      // doesn't stop her being free for this part of it.
      if (!clashes(clash, from, from + f.hours * HOUR_MS)) {
        slotId =
          coveringSlot(s.slots, f.start, f.hours, settings.minBookingHours)
            ?.id ?? null;
      }
    }
    const r = ratingOf.get(s.userId);
    ranked.push({
      free: !tooFar && (!f.start || slotId !== null),
      distance: distance ?? Infinity,
      stale: (s.availabilityUpdatedAt?.getTime() ?? 0) < staleBefore,
      card: {
        id: s.id,
        name: publicName(s.user.name),
        area: publicArea(s),
        hasPhoto: Boolean(s.photoPath) && s.photoPublic,
        distanceKm:
          // "1 km from Toronto" says nothing, so only for a single postal area.
          distance !== null &&
          f.place?.points.length === 1 &&
          s.showNeighbourhood
            ? Math.max(1, Math.round(distance))
            : null,
        hourly,
        estimate:
          f.start && f.hours
            ? estimateFor(rate, settings, f.start, f.hours, f.children, now)
            : null,
        agesCaredFor: s.agesCaredFor,
        languages: s.languages,
        vulnerableSectorCheck: vsc.has(s.userId),
        rating: r?._avg.rating ?? null,
        reviewCount: r?._count ?? 0,
        nextOpen: slots[0]?.startTime.toISOString() ?? null,
        slotId,
      },
    });
  }

  // Nearest first (unknown distances after known ones), then best rated.
  // Calendars nobody has touched in a month go last: they're the likeliest to
  // be wrong.
  ranked.sort((a, b) => {
    if (a.stale !== b.stale) return a.stale ? 1 : -1;
    if (a.distance !== b.distance) return a.distance - b.distance;
    return (b.card.rating ?? 0) - (a.card.rating ?? 0);
  });
  const hasTimes = (x: (typeof ranked)[number]) => (x.card.nextOpen ? 0 : 1);
  return {
    free: ranked.filter((x) => x.free).map((x) => x.card),
    // Alternatives: people with open times before people without.
    others: ranked
      .filter((x) => !x.free)
      .sort((a, b) => hasTimes(a) - hasTimes(b))
      .map((x) => x.card),
  };
}

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|curl|wget|python/i;

// Record what families look for, never who. Best-effort, and only for searches
// that asked for something.
export async function logSearch(
  f: SearchFilters,
  resultCount: number,
  userAgent: string | null,
): Promise<void> {
  if (!f.where && !f.start) return;
  if (!userAgent || BOT.test(userAgent)) return;
  try {
    await prisma.searchLog.create({
      data: {
        // Never what was typed: someone may paste a full address.
        area: f.place?.label ?? (f.where ? "Not recognised" : null),
        startsAt: f.start,
        hours: f.hours,
        children: f.children,
        resultCount,
      },
    });
  } catch (e) {
    console.error(`[sitter-search] could not log: ${String(e).slice(0, 200)}`);
  }
}
