"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getBusinessSettings } from "@/lib/settings";
import { computePrice, isLastMinute, sitterPayout } from "@/lib/pricing";
import { stripe, stripeEnabled } from "@/lib/stripe";
import { bookingChangeSchema, requestChangeSchema } from "@/lib/validation";
import {
  CHANGEABLE_STATUSES,
  availabilitySpan,
  canChangeBooking,
} from "@/lib/booking-change";
import {
  bookingNotifyInclude,
  notifyBookingChanged,
} from "@/lib/booking-notifications";
import { firstName } from "@/lib/public-sitter";
import { dt, money, time } from "@/lib/format";

export type BookingChangeState = { error?: string; saved?: string };

const HOUR_MS = 3600 * 1000;

// Thrown inside a transaction when the booking or the sitter's open hours moved
// underneath the edit, so the whole change rolls back.
class ChangeConflict extends Error {}

const CONFLICT_MESSAGE =
  "This booking or the sitter's availability changed while you were " +
  "editing. Reload the page and try again.";

function s(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

// Parent or Admin changes the start time, length or children of an unpaid
// booking. The new time must sit inside the hours the sitter published around
// the booking (see availabilitySpan), so an approved booking stays approved and
// the sitter is told rather than asked again. The price is recalculated at the
// sitter's rate snapshotted on this booking, with today's fee settings: the
// booking itself changed, so today's rules apply to it, but the hourly rate
// the sitter accepted does not move.
export async function changeBooking(
  _prev: BookingChangeState,
  fd: FormData,
): Promise<BookingChangeState> {
  const user = await requireUser();
  const parsed = bookingChangeSchema.safeParse({
    bookingId: s(fd, "bookingId"),
    startTime: s(fd, "startTime"),
    durationHours: s(fd, "durationHours"),
    childrenAgeRange: s(fd, "childrenAgeRange"),
    numberOfChildren: s(fd, "numberOfChildren"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid change." };
  }
  const d = parsed.data;

  const booking = await prisma.booking.findUnique({
    where: { id: d.bookingId },
    include: {
      ...bookingNotifyInclude,
      availabilitySlot: {
        include: { sitterProfile: { select: { city: true } } },
      },
    },
  });
  if (!booking) return { error: "Booking not found." };
  const isParent = booking.parentId === user.id;
  const isAdmin = user.role === "ADMIN";
  if (!isParent && !isAdmin) {
    return { error: "Only the parent or Ri'aya can change this booking." };
  }
  if (booking.paidAt) {
    return {
      error:
        "This booking is already paid, so it can't be changed here. " +
        "Please contact Ri'aya to change it.",
    };
  }
  if (!canChangeBooking(booking)) {
    return { error: "This booking can no longer be changed." };
  }

  const start = new Date(d.startTime);
  if (Number.isNaN(start.getTime())) {
    return { error: "That date and time isn't valid." };
  }
  if (start.getTime() <= Date.now()) {
    return { error: "Choose a start time in the future." };
  }
  const settings = await getBusinessSettings();
  if (d.durationHours < settings.minBookingHours) {
    return {
      error: `Bookings are a minimum of ${settings.minBookingHours} hours.`,
    };
  }
  const end = new Date(start.getTime() + d.durationHours * HOUR_MS);

  const timeChanged =
    start.getTime() !== booking.dateTime.getTime() ||
    d.durationHours !== booking.durationHours;
  if (
    !timeChanged &&
    d.numberOfChildren === booking.numberOfChildren &&
    d.childrenAgeRange === booking.childrenAgeRange
  ) {
    return { error: "Nothing has changed." };
  }

  const slot = booking.availabilitySlot;
  const span = await availabilitySpan(prisma, slot);
  if (
    timeChanged &&
    (start.getTime() < span.start.getTime() ||
      end.getTime() > span.end.getTime())
  ) {
    return {
      error:
        `${firstName(booking.sitter.name)} is available ${dt(span.start)} ` +
        `to ${time(span.end)}. Choose a time inside those hours, or contact ` +
        `Ri'aya to arrange a different time.`,
    };
  }

  // A rush fee is about notice given for the session. If the time didn't move,
  // the original booking's notice still stands.
  const lastMinute = timeChanged
    ? isLastMinute(start, settings.lastMinuteThresholdHours)
    : booking.isLastMinute;
  const price = computePrice(
    booking.listedRateSnapshot,
    d.durationHours,
    lastMinute,
    settings,
    start,
    d.numberOfChildren,
  );

  // A parent may already have opened the card form at the old amount. Move the
  // PaymentIntent to the new total first; Stripe refuses once the payment is
  // processing or done, and then the change must not go ahead.
  if (
    price.total !== booking.totalAmount &&
    stripeEnabled &&
    stripe &&
    booking.stripePaymentIntentId
  ) {
    try {
      await stripe.paymentIntents.update(booking.stripePaymentIntentId, {
        amount: price.total * 100,
      });
    } catch {
      return {
        error:
          "A card payment for this booking is already being processed, so " +
          "it can't be changed right now. Please contact Ri'aya.",
      };
    }
  }

  const before = {
    when: booking.dateTime,
    durationHours: booking.durationHours,
    numberOfChildren: booking.numberOfChildren,
    total: booking.totalAmount,
    sitterEarns: sitterPayout(booking),
  };

  try {
    await prisma.$transaction(async (tx) => {
      if (timeChanged) {
        // Absorb the neighbouring open blocks, move the booked block to the
        // new window, and give back whatever is left on either side.
        const openIds = span.openSlots.map((o) => o.id);
        if (openIds.length > 0) {
          const removed = await tx.availabilitySlot.deleteMany({
            where: { id: { in: openIds }, status: "OPEN" },
          });
          if (removed.count !== openIds.length) throw new ChangeConflict();
        }
        const moved = await tx.availabilitySlot.updateMany({
          where: {
            id: slot.id,
            status: "BOOKED",
            startTime: slot.startTime,
            endTime: slot.endTime,
          },
          data: { startTime: start, endTime: end },
        });
        if (moved.count === 0) throw new ChangeConflict();
        const leftovers = [
          { startTime: span.start, endTime: start },
          { startTime: end, endTime: span.end },
        ].filter((r) => r.endTime.getTime() > r.startTime.getTime());
        if (leftovers.length > 0) {
          await tx.availabilitySlot.createMany({
            data: leftovers.map((r) => ({
              sitterProfileId: slot.sitterProfileId,
              startTime: r.startTime,
              endTime: r.endTime,
              isLastMinuteEligible: slot.isLastMinuteEligible,
            })),
          });
        }
      }

      const updated = await tx.booking.updateMany({
        where: {
          id: booking.id,
          paidAt: null,
          status: { in: [...CHANGEABLE_STATUSES] },
          updatedAt: booking.updatedAt,
        },
        data: {
          dateTime: start,
          durationHours: d.durationHours,
          numberOfChildren: d.numberOfChildren,
          childrenAgeRange: d.childrenAgeRange,
          isLastMinute: lastMinute,
          baseAmount: price.base,
          rushFeeAmount: price.rushFee,
          extraChildFeeAmount: price.extraChildFee,
          lateNightFeeAmount: price.lateNightFee,
          overnightFeeAmount: price.overnightFee,
          platformFeeAmount: price.platformFee,
          totalAmount: price.total,
        },
      });
      if (updated.count === 0) throw new ChangeConflict();

      if (isAdmin && !isParent) {
        await tx.adminAuditLog.create({
          data: {
            actorId: user.id,
            targetUserId: booking.parentId,
            action: "booking:changed",
            detail:
              `Booking ${booking.bookingNumber}: ${dt(before.when)} ` +
              `${before.durationHours}h, ${before.numberOfChildren} children, ` +
              `${money(before.total)} -> ${dt(start)} ${d.durationHours}h, ` +
              `${d.numberOfChildren} children, ${money(price.total)}`,
          },
        });
      }
    });
  } catch (e) {
    if (e instanceof ChangeConflict) return { error: CONFLICT_MESSAGE };
    throw e;
  }

  await notifyBookingChanged(
    {
      ...booking,
      dateTime: start,
      durationHours: d.durationHours,
      numberOfChildren: d.numberOfChildren,
      platformFeeAmount: price.platformFee,
      totalAmount: price.total,
    },
    before,
    settings,
  );

  revalidatePath(`/bookings/${booking.id}`);
  revalidatePath("/parent");
  revalidatePath("/sitter");
  revalidatePath("/admin/bookings");
  return {
    saved:
      `Updated to ${dt(start)}–${time(end)} for ${d.numberOfChildren} ` +
      `${d.numberOfChildren === 1 ? "child" : "children"}. New total ` +
      `${money(price.total)}. ${firstName(booking.sitter.name)} has been told.`,
  };
}

// Parent changes an open request before any sitter picks it up. Nothing is
// booked or priced yet, so this only rewrites what sitters see on the board.
export async function changeBookingRequest(
  _prev: BookingChangeState,
  fd: FormData,
): Promise<BookingChangeState> {
  const user = await requireUser();
  const parsed = requestChangeSchema.safeParse({
    requestId: s(fd, "requestId"),
    startTime: s(fd, "startTime"),
    durationHours: s(fd, "durationHours"),
    childrenAgeRange: s(fd, "childrenAgeRange"),
    numberOfChildren: s(fd, "numberOfChildren"),
    notes: s(fd, "notes"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid change." };
  }
  const d = parsed.data;

  const request = await prisma.bookingRequest.findUnique({
    where: { id: d.requestId },
  });
  if (!request) return { error: "Request not found." };
  if (request.parentId !== user.id && user.role !== "ADMIN") {
    return { error: "Not your request." };
  }
  if (request.status !== "OPEN") {
    return {
      error:
        request.status === "CLAIMED"
          ? "A sitter has already picked up this request. Change the booking instead."
          : "This request was withdrawn.",
    };
  }

  const start = new Date(d.startTime);
  if (Number.isNaN(start.getTime())) {
    return { error: "Choose a valid date and start time." };
  }
  if (start.getTime() <= Date.now()) {
    return { error: "Choose a start time in the future." };
  }
  const settings = await getBusinessSettings();
  if (d.durationHours < settings.minBookingHours) {
    return {
      error: `Bookings are a minimum of ${settings.minBookingHours} hours.`,
    };
  }

  // Guard on status so a sitter claiming it at the same moment wins cleanly.
  const updated = await prisma.bookingRequest.updateMany({
    where: { id: request.id, status: "OPEN" },
    data: {
      startTime: start,
      durationHours: d.durationHours,
      childrenAgeRange: d.childrenAgeRange,
      numberOfChildren: d.numberOfChildren,
      notes: d.notes || null,
    },
  });
  if (updated.count === 0) {
    return {
      error:
        "A sitter picked up this request while you were editing. Check your bookings.",
    };
  }

  revalidatePath("/parent");
  revalidatePath("/sitter/requests");
  revalidatePath("/admin/requests");
  return {
    saved:
      `Request updated to ${dt(start)} for ${d.durationHours}h. Sitters ` +
      `browsing open requests see the new details.`,
  };
}
