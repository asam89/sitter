// Moving a booking to a different time (Admin only).
//
// Families ring to shift a session ("can we start at 5 instead of 4?"). Before
// this, the only route was cancel and rebook, which ran the refund policy,
// lost the waiver and payment state, and emailed everyone a cancellation.
//
// What a reschedule keeps and what it changes:
//   - Keeps: the parent, sitter, status, waiver, payment, the agreed hourly
//     rate (listedRateSnapshot) and the rush-fee decision made at booking time.
//     Moving a booking closer never adds a rush fee the family didn't agree to.
//   - Re-prices: base, extra-child, late-night, overnight and platform fee, from
//     the new hours and the current business settings, because those depend on
//     when the session runs.
//   - A paid booking can only move if the total stays the same: there is no
//     partial refund or top-up charge, so a price change on a paid booking has
//     to be cancelled and rebooked.
//   - Resets the pre-session reminders so they go out for the new time.

import type { Booking, BusinessSettings } from "@prisma/client";
import { computePrice, type PriceBreakdown } from "@/lib/pricing";

export const RESCHEDULABLE_STATUSES = ["REQUESTED", "APPROVED"] as const;

export function isReschedulable(
  b: Pick<Booking, "status" | "dateTime">,
  now = new Date(),
): boolean {
  return (
    (RESCHEDULABLE_STATUSES as readonly string[]).includes(b.status) &&
    b.dateTime > now
  );
}

// Price the booking at its new time, holding the agreed rate and rush-fee
// decision fixed (see the header comment).
export function repriceForReschedule(
  b: Pick<
    Booking,
    "listedRateSnapshot" | "isLastMinute" | "numberOfChildren"
  >,
  start: Date,
  durationHours: number,
  settings: BusinessSettings,
): PriceBreakdown {
  return computePrice(
    b.listedRateSnapshot,
    durationHours,
    b.isLastMinute,
    settings,
    start,
    b.numberOfChildren,
  );
}

// datetime-local wants "YYYY-MM-DDTHH:mm" in local time; the app runs in
// America/Toronto so server local time is the family's.
export function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}
