import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { Badge, ButtonLink, Card, buttonClass } from "@/components/ui";
import { dt } from "@/lib/format";
import {
  invoiceRef,
  invoiceTotals,
  issueDateLabel,
  lineAmountCents,
  moneyCents,
} from "@/lib/invoice-totals";
import { cardAvailable, payUrl } from "@/lib/invoice-payments";
import { getInvoiceSettings, sellerFor, sendBlocker } from "@/lib/invoices";
import { INVOICE_STATUS } from "../status";
import { InvoiceActions } from "./InvoiceActions";

export const dynamic = "force-dynamic";

export default async function InvoicePage({
  params,
}: {
  params: { id: string };
}) {
  await requireRole("ADMIN");
  const invoice = await prisma.invoice.findUnique({
    where: { id: params.id },
    include: {
      lines: { orderBy: { position: "asc" } },
      createdBy: { select: { name: true } },
    },
  });
  if (!invoice) notFound();
  const seller = sellerFor(invoice, await getInvoiceSettings());
  const totals = invoiceTotals(invoice.lines, invoice.hstBasisPoints);
  const draft = invoice.status === "DRAFT";
  const blocker = draft
    ? sendBlocker(seller, invoice.hstBasisPoints, cardAvailable(invoice))
    : null;
  const link = payUrl(invoice);

  const history = [
    `Created by ${invoice.createdBy.name}, ${dt(invoice.createdAt)}`,
    invoice.sentAt && `Finalized ${dt(invoice.sentAt)}`,
    invoice.emailedAt && `Last emailed to ${invoice.emailedTo}, ${dt(invoice.emailedAt)}`,
    invoice.paidAt &&
      `Paid ${invoice.stripePaymentIntentId ? "by card " : ""}${dt(invoice.paidAt)}${invoice.paidNote ? ` (${invoice.paidNote})` : ""}`,
    invoice.voidedAt && `Voided ${dt(invoice.voidedAt)}`,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/admin/invoices" className="text-sm underline">
          All invoices
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">
            {invoiceRef(invoice.invoiceNumber)}
          </h1>
          <Badge color={INVOICE_STATUS[invoice.status].color}>
            {INVOICE_STATUS[invoice.status].label}
          </Badge>
          <div className="flex gap-2 sm:ml-auto">
            {draft && (
              <ButtonLink href={`/admin/invoices/${invoice.id}/edit`} variant="secondary">
                Edit
              </ButtonLink>
            )}
            <a
              href={`/admin/invoices/${invoice.id}/pdf`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("secondary")}
            >
              {draft ? "Preview PDF" : "Open PDF"}
            </a>
          </div>
        </div>
      </div>

      {blocker && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          This can&apos;t be sent yet. {blocker}{" "}
          <Link href="/admin/invoices/settings" className="font-semibold underline">
            Open Invoice details
          </Link>
        </div>
      )}
      {draft && !invoice.clientEmail && (
        <p className="text-sm text-slate-600">
          To email this from the site, edit it and add the client&apos;s email
          address.
        </p>
      )}

      <Card>
        <InvoiceActions
          id={invoice.id}
          status={invoice.status}
          updatedAt={invoice.updatedAt.toISOString()}
          clientEmail={invoice.clientEmail}
          blocker={blocker}
          total={moneyCents(totals.total)}
          paidByCard={invoice.stripePaymentIntentId !== null}
        />
        {link && (
          <p className="mt-4 break-all text-sm">
            <span className="text-slate-500">Client&apos;s card payment link: </span>
            <a href={link} target="_blank" rel="noreferrer" className="underline">
              {link}
            </a>
          </p>
        )}
        {draft && cardAvailable(invoice) && (
          <p className="mt-4 text-sm text-slate-500">
            A card payment link is added to the invoice when you send it.
          </p>
        )}
        {invoice.stripePaymentIntentId && (
          <p className="mt-4 text-sm">
            Paid by card.{" "}
            <a
              href={`https://dashboard.stripe.com/payments/${invoice.stripePaymentIntentId}`}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              See the payment in Stripe
            </a>{" "}
            for the fee, or to refund it.
          </p>
        )}
      </Card>

      <Card className="space-y-4">
        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="break-words">
            <p className="text-slate-500">Bill to</p>
            <p className="font-medium">{invoice.clientName}</p>
            {invoice.project && <p>Project: {invoice.project}</p>}
            {invoice.clientContact && <p>{invoice.clientContact}</p>}
            {invoice.clientAddress && (
              <p className="whitespace-pre-line">{invoice.clientAddress}</p>
            )}
            {invoice.clientEmail && <p>{invoice.clientEmail}</p>}
          </div>
          <div>
            <p className="text-slate-500">Invoice date</p>
            <p>{issueDateLabel(invoice.issueDate)}</p>
            <p className="mt-2 text-slate-500">Payment due</p>
            <p>{invoice.paymentTerms}</p>
          </div>
        </div>
        {invoice.summary && (
          <p className="whitespace-pre-line text-sm">{invoice.summary}</p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left text-slate-500">
                <th className="py-2 pr-3 font-medium">Description</th>
                <th className="py-2 pr-3 text-right font-medium">Sitters / qty</th>
                <th className="py-2 pr-3 text-right font-medium">Hours each</th>
                <th className="py-2 pr-3 text-right font-medium">Rate</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((l) => (
                <tr key={l.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-3">
                    <p className="font-medium">{l.description}</p>
                    {l.details && <p className="text-slate-500">{l.details}</p>}
                  </td>
                  <td className="py-2 pr-3 text-right">{l.quantity}</td>
                  <td className="py-2 pr-3 text-right">
                    {l.hours === null ? "Flat" : Number(l.hours)}
                  </td>
                  <td className="py-2 pr-3 text-right">{moneyCents(l.rateCents)}</td>
                  <td className="py-2 text-right">{moneyCents(lineAmountCents(l))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto grid max-w-xs grid-cols-2 gap-y-1 text-sm [&>dd]:text-right">
          <dt>Subtotal</dt>
          <dd>{moneyCents(totals.subtotal)}</dd>
          {invoice.hstBasisPoints > 0 && (
            <>
              <dt>HST ({invoice.hstBasisPoints / 100}%)</dt>
              <dd>{moneyCents(totals.hst)}</dd>
            </>
          )}
          <dt className="text-base font-semibold">Total (CAD)</dt>
          <dd className="text-base font-semibold">{moneyCents(totals.total)}</dd>
        </dl>
        {invoice.notes && (
          <p className="whitespace-pre-line text-sm text-slate-600">
            {invoice.notes}
          </p>
        )}
      </Card>

      <Card className="text-sm">
        <h2 className="font-semibold">Your margin</h2>
        <p className="mt-1">
          You pay out {moneyCents(totals.cost)} and keep{" "}
          <strong>{moneyCents(totals.margin)}</strong>
          {invoice.hstBasisPoints > 0 && ", before HST"}.
        </p>
        <p className="mt-1 text-slate-500">
          {(invoice.stripePaymentIntentId || (invoice.status !== "PAID" && cardAvailable(invoice))) &&
            "Stripe's fee on a card payment comes out of this. "}
          {totals.costMissing &&
            "Some lines have no cost entered, so the real margin may be lower. "}
          Only Admins see this. It isn&apos;t on the invoice.
        </p>
      </Card>

      <ul className="space-y-1 text-xs text-slate-500">
        {history.map((h) => (
          <li key={String(h)}>{h}</li>
        ))}
      </ul>
    </div>
  );
}
