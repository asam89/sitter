// Moving a booking to a different time.
//
// Families ring or message to shift a session ("can we start at 5 instead of
// 4?"). Before this, the only route was cancel and rebook, which ran the refund
// policy, lost the waiver and payment state, and told everyone it was cancelled.
//
// Who can move a booking:
//   - Admin, from the booking page, applied immediately (src/lib/reschedule-actions.ts).
//   - The parent, from the booking page, up to the last-minute threshold
//     (default 12h) before both the current and the new start:
//       * still Requested: moves straight away; the sitter approves the new
//         time as part of approving the request.
//       * Approved: becomes a BookingTimeChange the sitter (or Admin) accepts
//         or declines, because the sitter committed to the original time.
//
// What a move keeps and what it changes:
//   - Keeps: parent, sitter, status, waiver, payment, the agreed hourly rate
//     (listedRateSnapshot) and the rush-fee decision made at booking time.
//   - Re-prices: base, extra-child, late-night, overnight and platform fee, from
//     the new hours and the current business settings.
//   - A paid booking can only move if the total stays the same: there is no
//     partial refund or top-up charge.
//   - The booking's slot moves to the new hours; any of the sitter's open hours
//     under the new window are carved out (as a normal booking does), so the
//     same hours can't be booked twice. The old hours are not reopened: the
//     sitter may not be free then (Admin-entered bookings never had an open
//     block), so they re-post them if they are.
//   - Resets the pre-session reminders so they go out for the new time.

import type {
  AvailabilitySlot,
  Booking,
  BusinessSettings,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { money } from "@/lib/format";
import { computePrice, type PriceBreakdown } from "@/lib/pricing";
import { bookingNotifyInclude } from "@/lib/booking-notifications";

const HOUR_MS = 3_600_000;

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

// Parents can change a booking until it is inside the last-minute window;
// after that they call Ri'aya, who can still move it.
export function parentCanChange(
  b: Pick<Booking, "status" | "dateTime">,
  settings: Pick<BusinessSettings, "lastMinuteThresholdHours">,
  now = new Date(),
): boolean {
  return (
    isReschedulable(b, now) &&
    b.dateTime.getTime() - now.getTime() >=
      settings.lastMinuteThresholdHours * HOUR_MS
  );
}

// Price the booking at its new time, holding the agreed rate and rush-fee
// decision fixed (see the header comment).
export function repriceForReschedule(
  b: Pick<Booking, "listedRateSnapshot" | "isLastMinute" | "numberOfChildren">,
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

type MovableBooking = Pick<
  Booking,
  | "id"
  | "status"
  | "dateTime"
  | "durationHours"
  | "paidAt"
  | "totalAmount"
  | "listedRateSnapshot"
  | "isLastMinute"
  | "numberOfChildren"
> & { availabilitySlot: Pick<AvailabilitySlot, "id" | "sitterProfileId"> };

export type NewTimeCheck =
  | { error: string }
  | {
      start: Date;
      end: Date;
      hours: number;
      price: PriceBreakdown;
      priceChanged: boolean;
      // Another of the sitter's BOOKED blocks overlapping the new hours.
      clash: AvailabilitySlot | null;
    };

// Everything a move must satisfy, for Admin and parent alike. `byParent` adds
// the parent's cut-off and turns a clash with another booking into a refusal
// (Admin only gets a warning, having usually just spoken to the sitter).
export async function checkNewTime(
  booking: MovableBooking,
  start: Date,
  hours: number,
  settings: BusinessSettings,
  { byParent }: { byParent: boolean },
  now = new Date(),
): Promise<NewTimeCheck> {
  if (Number.isNaN(start.getTime())) {
    return { error: "That date and time isn't valid." };
  }
  if (!Number.isInteger(hours) || hours < 1 || hours > 12) {
    return { error: "Bookings are between 1 and 12 hours." };
  }
  if (hours < settings.minBookingHours) {
    return {
      error: `Bookings are a minimum of ${settings.minBookingHours} hours.`,
    };
  }
  if (!isReschedulable(booking, now)) {
    return {
      error:
        "Only upcoming bookings that are requested or approved can be moved.",
    };
  }
  if (start <= now) {
    return { error: "The new start time has to be in the future." };
  }
  if (byParent) {
    const cutoff = settings.lastMinuteThresholdHours;
    if (
      !parentCanChange(booking, settings, now) ||
      start.getTime() - now.getTime() < cutoff * HOUR_MS
    ) {
      return {
        error:
          `Times can be changed online up to ${cutoff} hours before the ` +
          `booking, and to a time at least ${cutoff} hours away. For anything ` +
          `sooner, contact Ri'aya and we'll sort it out.`,
      };
    }
  }
  if (
    start.getTime() === booking.dateTime.getTime() &&
    hours === booking.durationHours
  ) {
    return { error: "That's the booking's current time." };
  }

  const price = repriceForReschedule(booking, start, hours, settings);
  const priceChanged = price.total !== booking.totalAmount;
  if (priceChanged && booking.paidAt) {
    return {
      error:
        `This booking is already paid and the new time would change the ` +
        `total from ${money(booking.totalAmount)} to ${money(price.total)}. Partial ` +
        `refunds and extra charges aren't supported online, so pick a time ` +
        `with the same total (for example the same number of hours outside ` +
        `late evening), or contact Ri'aya.`,
    };
  }

  const end = new Date(start.getTime() + hours * HOUR_MS);
  const clash = await prisma.availabilitySlot.findFirst({
    where: {
      sitterProfileId: booking.availabilitySlot.sitterProfileId,
      id: { not: booking.availabilitySlot.id },
      status: "BOOKED",
      startTime: { lt: end },
      endTime: { gt: start },
    },
    orderBy: { startTime: "asc" },
  });
  if (clash && byParent) {
    return {
      error:
        "Your sitter is already booked for part of that time. Pick another " +
        "time, or contact Ri'aya to find a different sitter.",
    };
  }

  return { start, end, hours, price, priceChanged, clash };
}

// Apply a checked move: booking, its slot, carving the sitter's open hours, and
// resetting reminders, in one transaction. Returns the booking ready for
// notifyBookingParties. Callers notify (best-effort) after it commits.
export async function applyNewTime(
  booking: MovableBooking,
  start: Date,
  hours: number,
  price: PriceBreakdown,
  extra?: (tx: Prisma.TransactionClient) => Promise<unknown>,
) {
  const end = new Date(start.getTime() + hours * HOUR_MS);
  const sitterProfileId = booking.availabilitySlot.sitterProfileId;

  return prisma.$transaction(async (tx) => {
    // Carve the new hours out of any open block, keeping the parts outside.
    const open = await tx.availabilitySlot.findMany({
      where: {
        sitterProfileId,
        status: "OPEN",
        startTime: { lt: end },
        endTime: { gt: start },
      },
    });
    for (const slot of open) {
      const keep: { startTime: Date; endTime: Date }[] = [];
      if (slot.startTime < start) {
        keep.push({ startTime: slot.startTime, endTime: start });
      }
      if (slot.endTime > end) {
        keep.push({ startTime: end, endTime: slot.endTime });
      }
      await tx.availabilitySlot.delete({ where: { id: slot.id } });
      if (keep.length) {
        await tx.availabilitySlot.createMany({
          data: keep.map((k) => ({
            sitterProfileId,
            startTime: k.startTime,
            endTime: k.endTime,
            isLastMinuteEligible: slot.isLastMinuteEligible,
          })),
        });
      }
    }

    await tx.availabilitySlot.update({
      where: { id: booking.availabilitySlot.id },
      data: { startTime: start, endTime: end },
    });
    if (extra) await extra(tx);
    return tx.booking.update({
      where: { id: booking.id },
      data: {
        dateTime: start,
        durationHours: hours,
        baseAmount: price.base,
        rushFeeAmount: price.rushFee,
        extraChildFeeAmount: price.extraChildFee,
        lateNightFeeAmount: price.lateNightFee,
        overnightFeeAmount: price.overnightFee,
        platformFeeAmount: price.platformFee,
        totalAmount: price.total,
        // Reminders were for the old time; let them go out for the new one.
        reminderSentAt: null,
        finalReminderSentAt: null,
      },
      include: bookingNotifyInclude,
    });
  });
}
