import { prisma } from "@/lib/prisma";
import { stripe, stripeEnabled } from "@/lib/stripe";
import { notifyBookingPaid } from "@/lib/booking-notifications";
import { notifyExtraTimePaid } from "@/lib/extra-time-notifications";

// A card booking becomes paid only once Stripe says the PaymentIntent
// succeeded. Both the browser (after confirming the card) and the Stripe
// webhook land here, so a parent closing the tab mid-payment still ends up
// with a confirmed booking. Idempotent: a second call is a no-op.
export async function markCardPaid(
  bookingId: string,
  paymentIntentId: string,
): Promise<{ paid: boolean; error?: string }> {
  if (!stripeEnabled || !stripe) return { paid: false, error: "No Stripe." };

  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (intent.metadata?.bookingId !== bookingId) {
    return { paid: false, error: "That payment is for a different booking." };
  }
  if (intent.status !== "succeeded") {
    return { paid: false, error: `Payment is ${intent.status}.` };
  }

  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) return { paid: false, error: "Booking not found." };
  if (booking.paidAt) return { paid: true };

  // Guarded on paidAt so the browser and the webhook racing each other mark
  // it paid (and send the confirmation) exactly once.
  const marked = await prisma.booking.updateMany({
    where: { id: bookingId, paidAt: null },
    data: {
      paidAt: new Date(),
      paymentMethod: "CARD",
      stripePaymentIntentId: intent.id,
    },
  });
  if (marked.count > 0) await notifyBookingPaid(bookingId);
  return { paid: true };
}

// The same for an extra-time charge. Its PaymentIntent carries extraTimeId
// (and never bookingId), so the two can't be mistaken for each other.
export async function markExtraTimeCardPaid(
  extraTimeId: string,
  paymentIntentId: string,
): Promise<{ paid: boolean; error?: string }> {
  if (!stripeEnabled || !stripe) return { paid: false, error: "No Stripe." };

  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (intent.metadata?.extraTimeId !== extraTimeId) {
    return { paid: false, error: "That payment is for something else." };
  }
  if (intent.status !== "succeeded") {
    return { paid: false, error: `Payment is ${intent.status}.` };
  }

  // A card that succeeds is paid even if the request was queried or cancelled
  // meanwhile: the money moved, so the record must say so (Admin refunds in
  // Stripe if it shouldn't have been).
  const marked = await prisma.extraTimeRequest.updateMany({
    where: { id: extraTimeId, paidAt: null },
    data: {
      status: "PAID",
      paidAt: new Date(),
      paymentMethod: "CARD",
      stripePaymentIntentId: intent.id,
    },
  });
  if (marked.count > 0) await notifyExtraTimePaid(extraTimeId);
  return { paid: true };
}
