"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { getBusinessSettings } from "@/lib/settings";
import { bookingRef, dt, money, time } from "@/lib/format";
import { appUrl, deliverBookingMessage } from "@/lib/booking-notifications";
import type { ActionResult } from "@/lib/sitter-profile-actions";

// Admin nudges a family to pay for an approved booking. Payment is what
// confirms a booking, so an unpaid one a day out is the thing Ri'aya chases
// most; before this, that meant writing the email by hand.
//
// Sent over the same channels as other booking messages and logged per
// attempt in Notification. The wording follows where the family is: still to
// accept the waiver and choose how to pay, or already chose e-Transfer and the
// money hasn't arrived.

// Stops a double click, or two Admins at once, sending the same reminder twice.
const COOLDOWN_MINUTES = 30;

export async function sendPaymentReminder(
  bookingId: string,
): Promise<ActionResult> {
  await requireRole("ADMIN");
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      parent: { select: { name: true, email: true, phone: true } },
      sitter: { select: { name: true } },
    },
  });
  if (!booking) return { ok: false, error: "Booking not found." };
  if (booking.status !== "APPROVED" || booking.paidAt) {
    return {
      ok: false,
      error: "Reminders are for approved bookings that haven't been paid.",
    };
  }
  if (booking.dateTime <= new Date()) {
    return { ok: false, error: "This booking has already started." };
  }
  if (
    booking.paymentReminderSentAt &&
    Date.now() - booking.paymentReminderSentAt.getTime() <
      COOLDOWN_MINUTES * 60_000
  ) {
    return {
      ok: false,
      error: `A reminder already went out at ${time(booking.paymentReminderSentAt)}; wait ${COOLDOWN_MINUTES} minutes before sending another.`,
    };
  }

  const settings = await getBusinessSettings();
  const ref = bookingRef(booking.bookingNumber);
  const end = new Date(
    booking.dateTime.getTime() + booking.durationHours * 3_600_000,
  );
  const when = `${dt(booking.dateTime)} to ${time(end)}`;
  const link = appUrl(`/bookings/${booking.id}`);
  const firstName = booking.parent.name.split(" ")[0] || booking.parent.name;
  const awaitingTransfer =
    booking.paymentMethod === "ETRANSFER" &&
    !!booking.waiverAcceptedAt &&
    !!settings.etransferEmail;

  const howToPay = awaitingTransfer
    ? `You chose Interac e-Transfer: please send ${money(booking.totalAmount)} ` +
      `to ${settings.etransferEmail} with ${ref} in the message. We'll confirm ` +
      `as soon as it arrives.`
    : `To confirm it, open your booking, accept the waiver and pay ` +
      `${money(booking.totalAmount)} by credit card` +
      (settings.etransferEmail
        ? ` or by Interac e-Transfer to ${settings.etransferEmail}`
        : "") +
      `: ${link}`;

  await deliverBookingMessage({
    bookingId: booking.id,
    settings,
    recipient: {
      userId: booking.parentId,
      email: booking.parent.email,
      phone: booking.parent.phone,
    },
    message: {
      subject: `Please complete your booking for ${dt(booking.dateTime)}`,
      body:
        `Hi ${firstName},\n\n` +
        `${booking.sitter.name} is booked for you on ${when} ` +
        `(${booking.durationHours}h, ${booking.numberOfChildren} ` +
        `${booking.numberOfChildren === 1 ? "child" : "children"}). ` +
        `Your booking isn't confirmed until it's paid.\n\n` +
        `${howToPay}\n\n` +
        `Booking ${ref}: ${link}\n` +
        `Questions? Just reply to this email.`,
    },
    smsBody:
      `Ri'aya: your ${dt(booking.dateTime)} booking with ` +
      `${booking.sitter.name} isn't confirmed until it's paid ` +
      `(${money(booking.totalAmount)}). ${link}`,
  });

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      paymentReminderSentAt: new Date(),
      paymentReminderCount: { increment: 1 },
    },
  });
  revalidatePath(`/bookings/${booking.id}`);
  revalidatePath("/admin/bookings");
  return { ok: true };
}
