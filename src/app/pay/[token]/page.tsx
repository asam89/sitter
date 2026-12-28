import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Card, PageTitle } from "@/components/ui";
import { invoiceRef, invoiceTotals, moneyCents } from "@/lib/invoice-totals";
import { payUrl, syncInvoicePayment } from "@/lib/invoice-payments";
import { getInvoiceSettings, sellerFor } from "@/lib/invoices";
import { PayButton } from "./PayButton";

export const dynamic = "force-dynamic";

// The address is the key to this page, so keep it out of search engines and
// out of the referrer sent to other sites.
export const metadata: Metadata = {
  title: "Pay an invoice",
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

// Where an organization pays its invoice by card. No account needed.
export default async function PayInvoicePage({
  params,
  searchParams,
}: {
  params: { token: string };
  searchParams: { done?: string };
}) {
  const find = () =>
    prisma.invoice.findUnique({
      where: { payToken: params.token },
      include: { lines: true },
    });
  let invoice = await find();
  if (!invoice || invoice.status === "DRAFT") notFound();
  // Don't make someone who has just paid wait for the webhook.
  if (invoice.status === "SENT" && (await syncInvoicePayment(invoice.id))) {
    invoice = (await find()) ?? invoice;
  }

  const seller = sellerFor(invoice, await getInvoiceSettings());
  const ref = invoiceRef(invoice.invoiceNumber);
  const total = moneyCents(
    invoiceTotals(invoice.lines, invoice.hstBasisPoints).total,
  );
  const contact = seller.email && (
    <a href={`mailto:${seller.email}`} className="underline">
      {seller.email}
    </a>
  );

  return (
    <div className="mx-auto max-w-md">
      <PageTitle title={`Invoice ${ref}`} subtitle={`From ${seller.businessName}`} />
      <Card className="space-y-4">
        <div className="break-words text-sm">
          <p className="text-slate-500">Billed to</p>
          <p className="font-medium">{invoice.clientName}</p>
          {invoice.summary && (
            <p className="mt-2 whitespace-pre-line">{invoice.summary}</p>
          )}
        </div>
        <p className="text-3xl font-bold">
          {total} <span className="text-base font-normal text-slate-500">CAD</span>
        </p>

        {invoice.status === "PAID" ? (
          <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
            This invoice is paid. Thank you.
          </p>
        ) : invoice.status === "VOID" ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            This invoice was cancelled, so there is nothing to pay.
          </p>
        ) : searchParams.done ? (
          <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Your payment is still being confirmed. Refresh this page in a
            minute. Please don&apos;t pay again.
          </p>
        ) : payUrl(invoice) ? (
          <>
            <PayButton token={params.token} total={total} />
            <p className="text-xs text-slate-500">
              You&apos;ll enter your card on Stripe&apos;s secure page.
              Ri&apos;aya never sees your card number.
            </p>
          </>
        ) : (
          <p className="text-sm">
            Card payment isn&apos;t available for this invoice. Please use the
            payment details on it.
          </p>
        )}
        {contact && <p className="text-sm text-slate-500">Questions? {contact}</p>}
      </Card>
    </div>
  );
}
