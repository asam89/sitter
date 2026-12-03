"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { getBusinessSettings } from "@/lib/settings";
import { dt, money, time } from "@/lib/format";
import {
  bookingNotifyInclude,
  notifyBookingParties,
} from "@/lib/booking-notifications";
import { isReschedulable, repriceForReschedule } from "@/lib/reschedule";

export type RescheduleState = {
  error?: string;
  // First submit: what will change, for the Admin to confirm.
  preview?: {
    from: string;
    to: string;
    oldTotal: string;
    newTotal: string;
    priceChanged: boolean;
    overlap?: string;
  };
  done?: string;
};

const schema = z.object({
  bookingId: z.string().min(1),
  startTime: z.string().min(1, "Choose the new date and start time."),
  durationHours: z.coerce
    .number()
    .int()
    .min(1, "Bookings are at least 1 hour.")
    .max(12, "Bookings can be up to 12 hours."),
  confirm: z.boolean(),
});

// Two steps: the first submit returns a preview (new time, old and new total,
// any clash with the sitter's other hours); the second, with confirm=1,
// applies it. See src/lib/reschedule.ts for what is kept and what is re-priced.
export async function rescheduleBooking(
  _prev: RescheduleState,
  fd: FormData,
): Promise<RescheduleState> {
  await requireRole("ADMIN");
  const parsed = schema.safeParse({
    bookingId: fd.get("bookingId"),
    startTime: fd.get("startTime"),
    durationHours: fd.get("durationHours"),
    confirm: fd.get("confirm") === "1",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid time." };
  }
  const d = parsed.data;

  const start = new Date(d.startTime);
  if (Number.isNaN(start.getTime())) {
    return { error: "That date and time isn't valid." };
  }
  if (start <= new Date()) {
    return { error: "The new start time has to be in the future." };
  }
  const end = new Date(start.getTime() + d.durationHours * 3_600_000);

  const settings = await getBusinessSettings();
  if (d.durationHours < settings.minBookingHours) {
    return {
      error: `Bookings are a minimum of ${settings.minBookingHours} hours.`,
    };
  }

  const booking = await prisma.booking.findUnique({
    where: { id: d.bookingId },
    include: {
      shiftCovers: { where: { status: "OPEN" }, select: { id: true } },
      availabilitySlot: { select: { id: true, sitterProfileId: true } },
    },
  });
  if (!booking) return { error: "Booking not found." };
  if (!isReschedulable(booking)) {
    return {
      error:
        "Only upcoming bookings that are requested or approved can be moved.",
    };
  }
  if (booking.shiftCovers.length > 0) {
    return {
      error:
        "This shift is offered to the sitter pool. Withdraw the offer before changing the time.",
    };
  }
  if (
    start.getTime() === booking.dateTime.getTime() &&
    d.durationHours === booking.durationHours
  ) {
    return { error: "That's the booking's current time." };
  }

  const price = repriceForReschedule(
    booking,
    start,
    d.durationHours,
    settings,
  );
  const priceChanged = price.total !== booking.totalAmount;
  if (priceChanged && booking.paidAt) {
    return {
      error:
        `This booking is already paid (${money(booking.totalAmount)}) and the ` +
        `new time would cost ${money(price.total)}. Partial refunds and top-up ` +
        `charges aren't supported, so keep the same price (e.g. the same ` +
        `number of hours outside the late-night window) or cancel and rebook.`,
    };
  }

  // A clash with the sitter's other hours is a warning, as on the new-booking
  // form: Admin has usually just spoken to the sitter.
  const conflict = await prisma.availabilitySlot.findFirst({
    where: {
      sitterProfileId: booking.availabilitySlot.sitterProfileId,
      id: { not: booking.availabilitySlot.id },
      startTime: { lt: end },
      endTime: { gt: start },
    },
    orderBy: { startTime: "asc" },
  });

  if (!d.confirm) {
    return {
      preview: {
        from: `${dt(booking.dateTime)}, ${booking.durationHours}h`,
        to: `${dt(start)} to ${time(end)}, ${d.durationHours}h`,
        oldTotal: money(booking.totalAmount),
        newTotal: money(price.total),
        priceChanged,
        overlap: conflict
          ? `The sitter already has a ${conflict.status === "BOOKED" ? "booked" : "posted open"} block from ${dt(conflict.startTime)} to ${time(conflict.endTime)}.`
          : undefined,
      },
    };
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.availabilitySlot.update({
      where: { id: booking.availabilitySlot.id },
      data: { startTime: start, endTime: end },
    });
    return tx.booking.update({
      where: { id: booking.id },
      data: {
        dateTime: start,
        durationHours: d.durationHours,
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

  // Best-effort: never undoes the change.
  await notifyBookingParties(
    "RESCHEDULED",
    ["PARENT", "SITTER"],
    updated,
    settings,
  );

  revalidatePath(`/bookings/${booking.id}`);
  revalidatePath("/admin/bookings");
  return {
    done: `Moved to ${dt(start)} to ${time(end)}; the family and the sitter have been told.`,
  };
}
