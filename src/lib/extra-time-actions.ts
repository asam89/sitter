"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/session";
import { getBusinessSettings } from "@/lib/settings";
import { stripe, stripeEnabled } from "@/lib/stripe";
import { markExtraTimeCardPaid } from "@/lib/payments";
import {
  extraTimeDisputeSchema,
  extraTimeReportSchema,
} from "@/lib/validation";
import {
  ACTIVE_EXTRA_TIME,
  EXTRA_TIME_GRACE_MINUTES,
  EXTRA_TIME_MAX_MINUTES,
  EXTRA_TIME_REPORT_DAYS,
  bookedEnd,
  durationLabel,
  extraTimePrice,
} from "@/lib/extra-time";
import {
  notifyExtraTimeCancelled,
  notifyExtraTimeDisputed,
  notifyExtraTimePaid,
  notifyExtraTimeReported,
} from "@/lib/extra-time-notifications";
import { money, time } from "@/lib/format";

export type ExtraTimeFormState = { error?: string; saved?: string };

function s(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function revalidate(bookingId: string) {
  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/admin/extra-time");
  revalidatePath("/sitter");
}

// Bookings that took place and were paid. APPROVED is included because a
// session nobody marked finished is still one the sitter worked.
const REPORTABLE_STATUSES = ["APPROVED", "IN_PROGRESS", "COMPLETED"];

// Sitter (or Admin on her behalf) reports when the session actually ended.
// Amounts are fixed now, from the booking's rate and today's fee settings.
export async function reportExtraTime(
  _prev: ExtraTimeFormState,
  fd: FormData,
): Promise<ExtraTimeFormState> {
  const user = await requireUser();
  const parsed = extraTimeReportSchema.safeParse({
    bookingId: s(fd, "bookingId"),
    actualEndTime: s(fd, "actualEndTime"),
    sitterNote: s(fd, "sitterNote"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const v = parsed.data;

  const booking = await prisma.booking.findUnique({
    where: { id: v.bookingId },
  });
  if (!booking) return { error: "Booking not found." };
  const isSitter = booking.sitterId === user.id;
  const isAdmin = user.role === "ADMIN";
  if (!isSitter && !isAdmin) {
    return { error: "Only the sitter or Ri'aya can report extra time." };
  }
  if (!REPORTABLE_STATUSES.includes(booking.status) || !booking.paidAt) {
    return { error: "Extra time can only be added to a paid booking." };
  }

  const end = bookedEnd(booking);
  const actual = new Date(v.actualEndTime);
  if (Number.isNaN(actual.getTime())) {
    return { error: "That time isn't valid." };
  }
  if (actual.getTime() <= end.getTime()) {
    return {
      error: `The booking ended at ${time(end)}. Enter a finish time after that.`,
    };
  }
  if (actual.getTime() > Date.now() + 5 * 60_000) {
    return { error: "Enter the time you actually finished, not a future time." };
  }
  if (
    Date.now() - end.getTime() >
    EXTRA_TIME_REPORT_DAYS * 24 * 3600_000
  ) {
    return {
      error:
        `Extra time has to be reported within ${EXTRA_TIME_REPORT_DAYS} ` +
        `days. Message Ri'aya and we'll help.`,
    };
  }
  const extraMinutes = Math.round((actual.getTime() - end.getTime()) / 60_000);
  if (extraMinutes > EXTRA_TIME_MAX_MINUTES) {
    return {
      error:
        "That's longer than extra time covers. Message Ri'aya and we'll " +
        "sort it out with the family.",
    };
  }

  const existing = await prisma.extraTimeRequest.findFirst({
    where: { bookingId: booking.id, status: { in: ACTIVE_EXTRA_TIME } },
  });
  if (existing) {
    return { error: "Extra time has already been reported for this booking." };
  }

  const settings = await getBusinessSettings();
  const price = extraTimePrice(booking, settings, extraMinutes);
  if (price.billedMinutes === 0) {
    return {
      error:
        `That's within the ${EXTRA_TIME_GRACE_MINUTES}-minute grace period, ` +
        `so there's nothing to bill. Thank you for staying!`,
    };
  }

  const request = await prisma.extraTimeRequest.create({
    data: {
      bookingId: booking.id,
      requestedById: user.id,
      actualEndTime: actual,
      extraMinutes,
      sitterNote: v.sitterNote || null,
      ...price,
    },
  });
  if (isAdmin && !isSitter) {
    await prisma.adminAuditLog.create({
      data: {
        actorId: user.id,
        targetUserId: booking.sitterId,
        action: "extra-time:reported",
        detail:
          `Booking ${booking.bookingNumber}: finished ${time(actual)}, ` +
          `billed ${price.billedMinutes} min, ${money(price.totalAmount)}`,
      },
    });
  }

  await notifyExtraTimeReported(request.id);
  revalidate(booking.id);
  return {
    saved:
      `Thanks! The family has been asked to pay ` +
      `${money(price.totalAmount)} for ${durationLabel(price.billedMinutes)}. ` +
      `You'll earn ${money(price.sitterAmount)} once it's paid.`,
  };
}

async function loadRequest(requestId: string) {
  return prisma.extraTimeRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: { booking: true },
  });
}

// Sitter takes back a report the family hasn't paid.
export async function withdrawExtraTime(requestId: string) {
  const user = await requireUser();
  const r = await loadRequest(requestId);
  if (r.booking.sitterId !== user.id) throw new Error("Not your booking");
  const updated = await prisma.extraTimeRequest.updateMany({
    where: { id: r.id, status: { in: ["PENDING", "DISPUTED"] }, paidAt: null },
    data: { status: "CANCELLED", resolvedById: user.id, resolvedAt: new Date() },
  });
  if (updated.count > 0) await notifyExtraTimeCancelled(r.id, "SITTER");
  revalidate(r.bookingId);
}

// Family, card step 1: open a PaymentIntent for the extra time. Tagged with
// extraTimeId only, so it can never be read as the booking's own payment.
export async function startExtraTimeCard(
  requestId: string,
): Promise<{ error?: string; clientSecret?: string }> {
  const user = await requireRole("PARENT");
  if (!stripeEnabled || !stripe) {
    return { error: "Card payments aren't switched on. Please use e-Transfer." };
  }
  const r = await loadRequest(requestId);
  if (r.booking.parentId !== user.id) throw new Error("Not your booking");
  if (r.status !== "PENDING") {
    return { error: "This isn't waiting for payment." };
  }
  const intent = r.stripePaymentIntentId
    ? await stripe.paymentIntents.retrieve(r.stripePaymentIntentId)
    : await stripe.paymentIntents.create({
        amount: r.totalAmount * 100,
        currency: "cad",
        capture_method: "automatic",
        automatic_payment_methods: { enabled: true },
        metadata: { extraTimeId: r.id },
      });
  if (!r.stripePaymentIntentId) {
    await prisma.extraTimeRequest.update({
      where: { id: r.id },
      data: { stripePaymentIntentId: intent.id },
    });
  }
  return { clientSecret: intent.client_secret ?? undefined };
}

// Family, card step 2: confirmed in the browser; Stripe is asked again before
// anything is marked paid (the webhook does the same).
export async function finalizeExtraTimeCard(
  requestId: string,
): Promise<{ error?: string }> {
  const user = await requireRole("PARENT");
  const r = await loadRequest(requestId);
  if (r.booking.parentId !== user.id) throw new Error("Not your booking");
  if (r.paidAt) return {};
  if (!r.stripePaymentIntentId) return { error: "No payment started." };
  const result = await markExtraTimeCardPaid(r.id, r.stripePaymentIntentId);
  revalidate(r.bookingId);
  return result.paid ? {} : { error: result.error };
}

// Family says they'll e-Transfer. Only an intention: Admin marks it paid when
// the money arrives.
export async function chooseExtraTimeEtransfer(requestId: string) {
  const user = await requireRole("PARENT");
  const r = await loadRequest(requestId);
  if (r.booking.parentId !== user.id) throw new Error("Not your booking");
  await prisma.extraTimeRequest.updateMany({
    where: { id: r.id, status: "PENDING" },
    data: { paymentMethod: "ETRANSFER" },
  });
  revalidate(r.bookingId);
}

// Family says the time isn't right. Nothing is due while Admin looks into it.
export async function disputeExtraTime(
  _prev: ExtraTimeFormState,
  fd: FormData,
): Promise<ExtraTimeFormState> {
  const user = await requireRole("PARENT");
  const parsed = extraTimeDisputeSchema.safeParse({
    requestId: s(fd, "requestId"),
    parentNote: s(fd, "parentNote"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const r = await loadRequest(parsed.data.requestId);
  if (r.booking.parentId !== user.id) return { error: "Not your booking." };
  const updated = await prisma.extraTimeRequest.updateMany({
    where: { id: r.id, status: "PENDING", paidAt: null },
    data: { status: "DISPUTED", parentNote: parsed.data.parentNote },
  });
  if (updated.count === 0) {
    return { error: "This can't be changed now. Reply to our email instead." };
  }
  await notifyExtraTimeDisputed(r.id);
  revalidate(r.bookingId);
  return {
    saved: "Thank you for letting us know. Nothing is due while we look into it.",
  };
}

async function audit(
  actorId: string,
  r: { bookingId: string; booking: { parentId: string; bookingNumber: number } },
  action: string,
  detail: string,
) {
  await prisma.adminAuditLog.create({
    data: {
      actorId,
      targetUserId: r.booking.parentId,
      action,
      detail: `Booking ${r.booking.bookingNumber}: ${detail}`,
    },
  });
}

// Admin, after talking to the family: the charge stands and they're asked to
// pay again.
export async function adminKeepExtraTime(requestId: string) {
  const admin = await requireRole("ADMIN");
  const r = await loadRequest(requestId);
  const updated = await prisma.extraTimeRequest.updateMany({
    where: { id: r.id, status: "DISPUTED" },
    data: { status: "PENDING", resolvedById: admin.id, resolvedAt: new Date() },
  });
  if (updated.count > 0) {
    await audit(admin.id, r, "extra-time:kept", money(r.totalAmount));
    await notifyExtraTimeReported(r.id, { alertAdmins: false });
  }
  revalidate(r.bookingId);
}

export async function adminCancelExtraTime(requestId: string) {
  const admin = await requireRole("ADMIN");
  const r = await loadRequest(requestId);
  const updated = await prisma.extraTimeRequest.updateMany({
    where: { id: r.id, status: { in: ["PENDING", "DISPUTED"] }, paidAt: null },
    data: {
      status: "CANCELLED",
      resolvedById: admin.id,
      resolvedAt: new Date(),
    },
  });
  if (updated.count > 0) {
    await audit(admin.id, r, "extra-time:cancelled", money(r.totalAmount));
    await notifyExtraTimeCancelled(r.id, "ADMIN");
  }
  revalidate(r.bookingId);
}

// Admin records an e-Transfer (or cash) from the family.
export async function adminMarkExtraTimePaid(requestId: string) {
  const admin = await requireRole("ADMIN");
  const r = await loadRequest(requestId);
  const updated = await prisma.extraTimeRequest.updateMany({
    where: { id: r.id, status: { in: ["PENDING", "DISPUTED"] }, paidAt: null },
    data: {
      status: "PAID",
      paidAt: new Date(),
      paymentMethod: r.paymentMethod ?? "ETRANSFER",
      paidRecordedById: admin.id,
    },
  });
  if (updated.count > 0) {
    await audit(admin.id, r, "extra-time:paid", money(r.totalAmount));
    await notifyExtraTimePaid(r.id);
  }
  revalidate(r.bookingId);
}

// Admin records sending the sitter her share (e-Transfer reference etc.).
export async function adminMarkExtraTimeSitterPaid(fd: FormData) {
  const admin = await requireRole("ADMIN");
  const r = await loadRequest(s(fd, "requestId"));
  const note = s(fd, "note").trim().slice(0, 200);
  await prisma.extraTimeRequest.updateMany({
    where: { id: r.id, sitterPaidAt: null },
    data: {
      sitterPaidAt: new Date(),
      sitterPaidRecordedById: admin.id,
      sitterPaidNote: note || null,
    },
  });
  await audit(
    admin.id,
    r,
    "extra-time:sitter-paid",
    `${money(r.sitterAmount)}${note ? ` (${note})` : ""}`,
  );
  revalidate(r.bookingId);
}
