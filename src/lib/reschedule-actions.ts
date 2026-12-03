"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/session";
import { getBusinessSettings } from "@/lib/settings";
import { dt, money, time } from "@/lib/format";
import {
  appUrl,
  deliverBookingMessage,
  notifyBookingParties,
} from "@/lib/booking-notifications";
import { applyNewTime, checkNewTime } from "@/lib/reschedule";

// Admin moves (applied at once) and parent changes (applied at once while the
// booking is still Requested, otherwise sent to the sitter to accept). Both are
// two-step: the first submit returns a preview, the second (confirm=1) acts.
// The rules live in src/lib/reschedule.ts.

export type RescheduleState = {
  error?: string;
  preview?: {
    from: string;
    to: string;
    oldTotal: string;
    newTotal: string;
    priceChanged: boolean;
    clash?: string;
    // What confirming will do, in the person's own terms.
    outcome: string;
  };
  done?: string;
};

const schema = z.object({
  bookingId: z.string().min(1),
  startTime: z.string().min(1, "Choose the new date and start time."),
  durationHours: z.coerce.number().int(),
  confirm: z.boolean(),
});

function parse(fd: FormData) {
  return schema.safeParse({
    bookingId: fd.get("bookingId"),
    startTime: fd.get("startTime"),
    durationHours: fd.get("durationHours"),
    confirm: fd.get("confirm") === "1",
  });
}

const bookingForMove = {
  availabilitySlot: { select: { id: true, sitterProfileId: true } },
  shiftCovers: { where: { status: "OPEN" as const }, select: { id: true } },
  timeChanges: {
    where: { status: "PENDING" as const },
    select: { id: true },
  },
  parent: { select: { name: true, email: true, phone: true } },
  sitter: { select: { name: true, email: true, phone: true } },
};

function revalidate(bookingId: string) {
  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/admin/bookings");
  revalidatePath("/sitter");
  revalidatePath("/parent");
}

// ---------------- Admin: move now ----------------

export async function rescheduleBooking(
  _prev: RescheduleState,
  fd: FormData,
): Promise<RescheduleState> {
  await requireRole("ADMIN");
  const parsed = parse(fd);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid time." };
  }
  const d = parsed.data;
  const booking = await prisma.booking.findUnique({
    where: { id: d.bookingId },
    include: bookingForMove,
  });
  if (!booking) return { error: "Booking not found." };
  if (booking.shiftCovers.length > 0) {
    return {
      error:
        "This shift is offered to the sitter pool. Withdraw the offer before changing the time.",
    };
  }
  if (booking.timeChanges.length > 0) {
    return {
      error:
        "The family has asked for a different time. Accept or decline that request first.",
    };
  }

  const settings = await getBusinessSettings();
  const check = await checkNewTime(
    booking,
    new Date(d.startTime),
    d.durationHours,
    settings,
    { byParent: false },
  );
  if ("error" in check) return { error: check.error };

  if (!d.confirm) {
    return {
      preview: {
        from: `${dt(booking.dateTime)}, ${booking.durationHours}h`,
        to: `${dt(check.start)} to ${time(check.end)}, ${check.hours}h`,
        oldTotal: money(booking.totalAmount),
        newTotal: money(check.price.total),
        priceChanged: check.priceChanged,
        clash: check.clash
          ? `The sitter already has a booking from ${dt(check.clash.startTime)} to ${time(check.clash.endTime)}.`
          : undefined,
        outcome: "The family and the sitter will be emailed / texted the new time.",
      },
    };
  }

  const updated = await applyNewTime(
    booking,
    check.start,
    check.hours,
    check.price,
  );
  await notifyBookingParties("RESCHEDULED", ["PARENT", "SITTER"], updated, settings);
  revalidate(booking.id);
  return {
    done: `Moved to ${dt(check.start)} to ${time(check.end)}; the family and the sitter have been told.`,
  };
}

// ---------------- Parent: change or ask to change ----------------

export async function requestTimeChange(
  _prev: RescheduleState,
  fd: FormData,
): Promise<RescheduleState> {
  const user = await requireRole("PARENT");
  const parsed = parse(fd);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid time." };
  }
  const d = parsed.data;
  const booking = await prisma.booking.findUnique({
    where: { id: d.bookingId },
    include: bookingForMove,
  });
  if (!booking || booking.parentId !== user.id) {
    return { error: "Booking not found." };
  }
  if (booking.shiftCovers.length > 0) {
    return {
      error:
        "Ri'aya is finding a new sitter for this booking, so the time can't change right now. Contact Ri'aya if you need to.",
    };
  }
  if (booking.timeChanges.length > 0) {
    return {
      error:
        "You've already asked for a new time. Withdraw that request to ask for a different one.",
    };
  }

  const settings = await getBusinessSettings();
  const check = await checkNewTime(
    booking,
    new Date(d.startTime),
    d.durationHours,
    settings,
    { byParent: true },
  );
  if ("error" in check) return { error: check.error };

  const sitterName = booking.sitter.name;
  const needsSitter = booking.status === "APPROVED";

  if (!d.confirm) {
    return {
      preview: {
        from: `${dt(booking.dateTime)}, ${booking.durationHours}h`,
        to: `${dt(check.start)} to ${time(check.end)}, ${check.hours}h`,
        oldTotal: money(booking.totalAmount),
        newTotal: money(check.price.total),
        priceChanged: check.priceChanged,
        outcome: needsSitter
          ? `${sitterName} has already confirmed the current time, so we'll ask them to accept the new one. Your booking stays as it is until they do.`
          : `Your booking moves now. ${sitterName} hasn't confirmed yet and will see the new time when they do.`,
      },
    };
  }

  if (!needsSitter) {
    const updated = await applyNewTime(
      booking,
      check.start,
      check.hours,
      check.price,
    );
    await notifyBookingParties("RESCHEDULED", ["SITTER"], updated, settings);
    revalidate(booking.id);
    return {
      done: `Your booking is now ${dt(check.start)} to ${time(check.end)}; we've let ${sitterName} know.`,
    };
  }

  await prisma.bookingTimeChange.create({
    data: {
      bookingId: booking.id,
      requestedById: user.id,
      dateTime: check.start,
      durationHours: check.hours,
      totalAmount: check.price.total,
    },
  });
  const sitterEarns = check.price.total - check.price.platformFee;
  await deliverBookingMessage({
    bookingId: booking.id,
    settings,
    recipient: {
      userId: booking.sitterId,
      email: booking.sitter.email,
      phone: booking.sitter.phone,
    },
    message: {
      subject: `${booking.parent.name} asked to move your ${dt(booking.dateTime)} booking`,
      body:
        `${booking.parent.name} would like to change their booking from ` +
        `${dt(booking.dateTime)} (${booking.durationHours}h) to ` +
        `${dt(check.start)} to ${time(check.end)} (${check.hours}h). You'd earn ` +
        `${money(sitterEarns)}. Accept or decline: ${appUrl(`/bookings/${booking.id}`)}`,
    },
  });
  revalidate(booking.id);
  return {
    done: `We've asked ${sitterName} to accept ${dt(check.start)} to ${time(check.end)}; your booking stays at the current time until they do, and we'll let you know.`,
  };
}

export async function withdrawTimeChange(changeId: string): Promise<void> {
  const user = await requireUser();
  const change = await prisma.bookingTimeChange.findUnique({
    where: { id: changeId },
    include: { booking: { select: { parentId: true } } },
  });
  if (!change || change.status !== "PENDING") return;
  if (change.booking.parentId !== user.id && user.role !== "ADMIN") {
    throw new Error("Not your booking");
  }
  await prisma.bookingTimeChange.update({
    where: { id: changeId },
    data: { status: "WITHDRAWN", decidedById: user.id, decidedAt: new Date() },
  });
  revalidate(change.bookingId);
}

// ---------------- Sitter / Admin: answer a parent's request ----------------

export type DecisionResult = { ok: boolean; error?: string };

async function loadForDecision(changeId: string) {
  const user = await requireUser();
  const change = await prisma.bookingTimeChange.findUnique({
    where: { id: changeId },
    include: { booking: { include: bookingForMove } },
  });
  if (!change || change.status !== "PENDING") {
    return { error: "That request has already been answered." } as const;
  }
  const allowed =
    user.role === "ADMIN" ||
    (user.role === "SITTER" && change.booking.sitterId === user.id);
  if (!allowed) return { error: "Not your booking." } as const;
  return { user, change } as const;
}

export async function acceptTimeChange(
  changeId: string,
): Promise<DecisionResult> {
  const loaded = await loadForDecision(changeId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { user, change } = loaded;
  const booking = change.booking;

  // Re-check now: the booking, the sitter's calendar or the settings may have
  // changed since the parent asked. The parent's cut-off doesn't apply to the
  // sitter's answer, but a clash with another booking still does.
  const settings = await getBusinessSettings();
  const check = await checkNewTime(
    booking,
    change.dateTime,
    change.durationHours,
    settings,
    { byParent: false },
  );
  if ("error" in check) return { ok: false, error: check.error };
  if (check.clash) {
    return {
      ok: false,
      error: `There's another booking from ${dt(check.clash.startTime)} to ${time(check.clash.endTime)}. Decline this request, or contact Ri'aya.`,
    };
  }

  const updated = await applyNewTime(
    booking,
    check.start,
    check.hours,
    check.price,
    (tx) =>
      tx.bookingTimeChange.update({
        where: { id: change.id },
        data: {
          status: "ACCEPTED",
          decidedById: user.id,
          decidedAt: new Date(),
        },
      }),
  );
  await notifyBookingParties(
    "RESCHEDULED",
    user.role === "ADMIN" ? ["PARENT", "SITTER"] : ["PARENT"],
    updated,
    settings,
  );
  revalidate(booking.id);
  return { ok: true };
}

export async function declineTimeChange(
  changeId: string,
): Promise<DecisionResult> {
  const loaded = await loadForDecision(changeId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { user, change } = loaded;
  const booking = change.booking;

  await prisma.bookingTimeChange.update({
    where: { id: change.id },
    data: { status: "DECLINED", decidedById: user.id, decidedAt: new Date() },
  });
  const settings = await getBusinessSettings();
  await deliverBookingMessage({
    bookingId: booking.id,
    settings,
    recipient: {
      userId: booking.parentId,
      email: booking.parent.email,
      phone: booking.parent.phone,
    },
    message: {
      subject: `Your booking stays at ${dt(booking.dateTime)}`,
      body:
        `${booking.sitter.name} can't make ${dt(change.dateTime)}, so your ` +
        `booking stays at ${dt(booking.dateTime)} (${booking.durationHours}h). ` +
        `If that no longer works, contact Ri'aya and we'll help: ` +
        appUrl(`/bookings/${booking.id}`),
    },
  });
  revalidate(booking.id);
  return { ok: true };
}
