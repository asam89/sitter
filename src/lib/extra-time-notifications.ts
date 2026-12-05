// Emails about extra time. Every function here is best-effort and never
// throws: the request is already saved, and a delivery problem must not undo
// it or surface as an error to the person who acted.
//
// Families only ever see the total for the extra time, never Ri'aya's share.

import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/settings";
import { appUrl, deliverBookingMessage } from "@/lib/booking-notifications";
import { notifyAdminsOfExtraTime } from "@/lib/admin-notifications";
import { bookingRef, d, money, time } from "@/lib/format";
import { bookedEnd, durationLabel } from "@/lib/extra-time";
import { firstName } from "@/lib/public-sitter";

async function load(requestId: string) {
  const [request, settings] = await Promise.all([
    prisma.extraTimeRequest.findUnique({
      where: { id: requestId },
      include: {
        booking: {
          include: {
            parent: { select: { name: true, email: true, phone: true } },
            sitter: { select: { name: true, email: true, phone: true } },
          },
        },
      },
    }),
    getBusinessSettings(),
  ]);
  if (!request) return null;
  const b = request.booking;
  return {
    request,
    settings,
    booking: b,
    link: appUrl(`/bookings/${b.id}`),
    parentFirst: firstName(b.parent.name),
    sitterFirst: firstName(b.sitter.name),
    parent: { userId: b.parentId, email: b.parent.email, phone: b.parent.phone },
    sitter: { userId: b.sitterId, email: b.sitter.email, phone: b.sitter.phone },
  };
}

async function safely(label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    console.error(`[notify] extra time ${label}: ${String(e).slice(0, 200)}`);
  }
}

// The family hears about it kindly: a thank-you first, what happened, the
// amount, and an easy way to say it doesn't look right. Admins are alerted on
// the first report only, not when an Admin re-sends it after a query.
export async function notifyExtraTimeReported(
  requestId: string,
  opts: { alertAdmins?: boolean } = {},
) {
  await safely("reported", async () => {
    const ctx = await load(requestId);
    if (!ctx) return;
    const { request: r, booking: b } = ctx;
    const end = bookedEnd(b);
    await deliverBookingMessage({
      bookingId: b.id,
      settings: ctx.settings,
      recipient: ctx.parent,
      message: {
        subject: `${ctx.sitterFirst} stayed a little longer on ${d(b.dateTime)}`,
        body:
          `Salaam ${ctx.parentFirst},\n\n` +
          `Thank you for having ${ctx.sitterFirst} care for your family on ` +
          `${d(b.dateTime)}. We hope it was a lovely time.\n\n` +
          `${ctx.sitterFirst} has entered the final hours for that session. ` +
          `Your booking was until ${time(end)}, and ${ctx.sitterFirst} stayed ` +
          `until ${time(r.actualEndTime)}, so there was ` +
          `${durationLabel(r.billedMinutes)} of extra care.\n\n` +
          `That extra time comes to ${money(r.totalAmount)}, at the same rate ` +
          `as the rest of your booking. Nothing else on your booking has ` +
          `changed.\n\n` +
          `You can pay by card or e-Transfer on your booking page, or let us ` +
          `know if the timing doesn't match what you remember:\n${ctx.link}\n\n` +
          `Thank you for being part of the Ri'aya community.\n\n` +
          `Warmly,\nThe Ri'aya team`,
      },
      smsBody:
        `Ri'aya: ${ctx.sitterFirst} stayed until ${time(r.actualEndTime)} on ` +
        `${d(b.dateTime)}. The extra time is ${money(r.totalAmount)}. Details ` +
        `and payment: ${ctx.link}`,
    });
    if (opts.alertAdmins === false) return;
    await notifyAdminsOfExtraTime({
      bookingId: b.id,
      bookingNumber: b.bookingNumber,
      subject: `Extra time reported: ${money(r.totalAmount)}`,
      body:
        `${b.sitter.name} reported finishing at ${time(r.actualEndTime)} ` +
        `(booked until ${time(end)} on ${d(b.dateTime)}). Billed ` +
        `${durationLabel(r.billedMinutes)}: family ${money(r.totalAmount)}, ` +
        `sitter ${money(r.sitterAmount)}, Ri'aya ${money(r.platformFeeAmount)}.` +
        (r.sitterNote ? `\n\nSitter's note: ${r.sitterNote}` : "") +
        `\n\nThe family has been emailed and asked to pay.`,
    });
  });
}

// A family said the time isn't right. Admin decides; the sitter isn't drawn
// into a back-and-forth with the family.
export async function notifyExtraTimeDisputed(requestId: string) {
  await safely("disputed", async () => {
    const ctx = await load(requestId);
    if (!ctx) return;
    const { request: r, booking: b } = ctx;
    await notifyAdminsOfExtraTime({
      bookingId: b.id,
      bookingNumber: b.bookingNumber,
      subject: `Family queried extra time`,
      body:
        `${b.parent.name} has a question about the ${money(r.totalAmount)} ` +
        `extra time on ${bookingRef(b.bookingNumber)} (sitter reported ` +
        `finishing at ${time(r.actualEndTime)}).\n\n` +
        `Their note: ${r.parentNote ?? "(none)"}\n\n` +
        `On the booking page you can keep it (the family is asked to pay ` +
        `again), or cancel it.`,
    });
    await deliverBookingMessage({
      bookingId: b.id,
      settings: ctx.settings,
      recipient: ctx.parent,
      channels: ["EMAIL"],
      message: {
        subject: `We've got your note about the extra time`,
        body:
          `Salaam ${ctx.parentFirst},\n\n` +
          `Thank you for letting us know. Nothing is due while we look into ` +
          `it, and we'll be in touch soon.\n\n` +
          `Warmly,\nThe Ri'aya team`,
      },
    });
  });
}

// Payment landed: tell the sitter it's on its way and thank the family.
export async function notifyExtraTimePaid(requestId: string) {
  await safely("paid", async () => {
    const ctx = await load(requestId);
    if (!ctx) return;
    const { request: r, booking: b } = ctx;
    await deliverBookingMessage({
      bookingId: b.id,
      settings: ctx.settings,
      recipient: ctx.sitter,
      message: {
        subject: `Extra time paid — ${d(b.dateTime)}`,
        body:
          `${b.parent.name} has paid for the extra ` +
          `${durationLabel(r.billedMinutes)} on ${d(b.dateTime)}. Ri'aya will ` +
          `send you ${money(r.sitterAmount)} for it. Details: ${ctx.link}`,
      },
    });
    await deliverBookingMessage({
      bookingId: b.id,
      settings: ctx.settings,
      recipient: ctx.parent,
      channels: ["EMAIL"],
      message: {
        subject: `Thank you — extra time paid`,
        body:
          `Salaam ${ctx.parentFirst},\n\n` +
          `We've received ${money(r.totalAmount)} for the extra time with ` +
          `${ctx.sitterFirst} on ${d(b.dateTime)}. Thank you!\n\n` +
          `Warmly,\nThe Ri'aya team`,
      },
    });
  });
}

// Cancelled by Admin or withdrawn by the sitter: whoever was waiting on it
// hears that nothing is owed.
export async function notifyExtraTimeCancelled(
  requestId: string,
  by: "SITTER" | "ADMIN",
) {
  await safely("cancelled", async () => {
    const ctx = await load(requestId);
    if (!ctx) return;
    const { booking: b } = ctx;
    await deliverBookingMessage({
      bookingId: b.id,
      settings: ctx.settings,
      recipient: ctx.parent,
      channels: ["EMAIL"],
      message: {
        subject: `Nothing more is due for ${d(b.dateTime)}`,
        body:
          `Salaam ${ctx.parentFirst},\n\n` +
          `The extra time for your session with ${ctx.sitterFirst} on ` +
          `${d(b.dateTime)} has been cancelled, so nothing more is due. ` +
          `If you already sent an e-Transfer for it, reply to this email and ` +
          `we'll sort it out.\n\n` +
          `Warmly,\nThe Ri'aya team`,
      },
    });
    if (by === "ADMIN") {
      await deliverBookingMessage({
        bookingId: b.id,
        settings: ctx.settings,
        recipient: ctx.sitter,
        channels: ["EMAIL"],
        message: {
          subject: `Extra time cancelled — ${d(b.dateTime)}`,
          body:
            `Ri'aya has cancelled the extra time you reported for ` +
            `${d(b.dateTime)}. If you have questions, reply to this email. ` +
            `Details: ${ctx.link}`,
        },
      });
    }
  });
}
