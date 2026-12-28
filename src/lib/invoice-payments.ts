import type { Invoice, InvoiceLine } from "@prisma/client";
import { notifyAdminsInvoicePaid } from "@/lib/admin-notifications";
import { invoiceRef, invoiceTotals, moneyCents } from "@/lib/invoice-totals";
import { appUrl } from "@/lib/newsletter";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

// Card payment for invoices, through Stripe Checkout (see docs/invoices.md).
// Card details are typed on Stripe's page and never touch this app.

type InvoiceWithLines = Invoice & { lines: InvoiceLine[] };

// Stripe refuses card charges under 50 cents.
const MIN_CARD_CENTS = 50;

function totalCents(invoice: InvoiceWithLines): number {
  return invoiceTotals(invoice.lines, invoice.hstBasisPoints).total;
}

export function cardAvailable(invoice: InvoiceWithLines): boolean {
  return stripe !== null && invoice.allowCard && totalCents(invoice) >= MIN_CARD_CENTS;
}

// The link to print on the invoice, only while there is something to pay.
export function payUrl(invoice: InvoiceWithLines): string | null {
  if (invoice.status !== "SENT" || !invoice.payToken || !cardAvailable(invoice)) {
    return null;
  }
  return appUrl(`/pay/${invoice.payToken}`);
}

// Returns the Stripe page to send the client to, or null when the invoice
// can't be paid by card (any more).
export async function startInvoiceCheckout(token: string): Promise<string | null> {
  const invoice = await prisma.invoice.findUnique({
    where: { payToken: token },
    include: { lines: true },
  });
  const returnTo = invoice && payUrl(invoice);
  if (!stripe || !invoice || !returnTo) return null;

  const previousId = invoice.stripeCheckoutSessionId;
  if (previousId) {
    const previous = await stripe.checkout.sessions.retrieve(previousId);
    if (previous.status === "open" && previous.url) return previous.url;
    if (previous.status === "complete") {
      // Already paid; the page shows it once the payment is recorded.
      await syncInvoicePayment(invoice.id);
      return returnTo;
    }
  }

  const ref = invoiceRef(invoice.invoiceNumber);
  const metadata = { invoiceId: invoice.id };
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "cad",
            unit_amount: totalCents(invoice),
            product_data: {
              name: `Invoice ${ref}`,
              ...(invoice.summary ? { description: invoice.summary } : {}),
            },
          },
        },
      ],
      metadata,
      payment_intent_data: { metadata, description: `Invoice ${ref}` },
      success_url: `${returnTo}?done=1`,
      cancel_url: returnTo,
    },
    // Two clicks at once get the same session back instead of two.
    { idempotencyKey: `invoice-${invoice.id}-${previousId ?? "first"}` },
  );

  const { count } = await prisma.invoice.updateMany({
    where: { id: invoice.id, status: "SENT", stripeCheckoutSessionId: previousId },
    data: { stripeCheckoutSessionId: session.id },
  });
  if (count === 0) {
    const now = await prisma.invoice.findUnique({ where: { id: invoice.id } });
    // Fine if the other click stored this same session. Otherwise the invoice
    // was voided or paid meanwhile, so this session must not stay payable.
    if (now?.status !== "SENT" || now.stripeCheckoutSessionId !== session.id) {
      await stripe.checkout.sessions.expire(session.id).catch(() => {});
      return null;
    }
  }
  return session.url;
}

// Records a payment Stripe has finished but the webhook hasn't reported yet.
// Returns true when the invoice has been paid by card. Never throws.
export async function syncInvoicePayment(invoiceId: string): Promise<boolean> {
  try {
    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!stripe || !invoice?.stripeCheckoutSessionId) return false;
    if (invoice.stripePaymentIntentId) return true;
    const session = await stripe.checkout.sessions.retrieve(
      invoice.stripeCheckoutSessionId,
    );
    if (session.payment_status !== "paid" || !session.payment_intent) return false;
    const intentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent.id;
    return await markInvoiceCardPaid(invoiceId, intentId);
  } catch (e) {
    console.error(`[invoice-payments] sync failed: ${String(e).slice(0, 200)}`);
    return false;
  }
}

// Stops the client's open Stripe page once the invoice is voided or paid some
// other way. Returns true if they had already paid by card. Never throws: if
// Stripe can't be reached the session ends by itself within a day, and a
// payment made before then is still recorded and flagged.
export async function closeInvoiceCheckout(invoiceId: string): Promise<boolean> {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!stripe || !invoice?.stripeCheckoutSessionId) return false;
  try {
    await stripe.checkout.sessions.expire(invoice.stripeCheckoutSessionId);
    return false;
  } catch {
    // Stripe refuses to expire a session that is finished, paid or not.
    return syncInvoicePayment(invoiceId);
  }
}

// The single place an invoice becomes paid by card. Called by the webhook and
// when the client returns, in either order; only the first call counts.
export async function markInvoiceCardPaid(
  invoiceId: string,
  paymentIntentId: string,
): Promise<boolean> {
  if (!stripe) return false;
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (intent.metadata?.invoiceId !== invoiceId || intent.status !== "succeeded") {
    return false;
  }
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) return false;

  // The money moved, so it is recorded whatever state the invoice is in.
  const { count } = await prisma.invoice.updateMany({
    where: { id: invoiceId, stripePaymentIntentId: null },
    data: {
      status: "PAID",
      paidAt: new Date(),
      voidedAt: null,
      stripePaymentIntentId: intent.id,
    },
  });
  if (count > 0) {
    await notifyAdminsInvoicePaid({
      invoiceId,
      ref: invoiceRef(invoice.invoiceNumber),
      clientName: invoice.clientName,
      total: moneyCents(intent.amount_received),
      warning:
        invoice.status === "VOID"
          ? "This invoice had been voided. If they shouldn't have paid it, refund the payment in Stripe."
          : invoice.status === "PAID"
            ? "This invoice was already marked as paid. If the money came in twice, refund the card payment in Stripe."
            : null,
    });
  }
  return true;
}
