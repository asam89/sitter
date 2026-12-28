import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { Badge, ButtonLink, Card, EmptyState, PageTitle } from "@/components/ui";
import {
  invoiceRef,
  invoiceTotals,
  issueDateLabel,
  moneyCents,
} from "@/lib/invoice-totals";
import { INVOICE_STATUS } from "./status";

export const dynamic = "force-dynamic";

export default async function AdminInvoicesPage() {
  await requireRole("ADMIN");
  const invoices = await prisma.invoice.findMany({
    orderBy: { invoiceNumber: "desc" },
    include: { lines: true },
  });
  const rows = invoices.map((invoice) => ({
    invoice,
    totals: invoiceTotals(invoice.lines, invoice.hstBasisPoints),
  }));
  const sum = (status: string) =>
    rows
      .filter((r) => r.invoice.status === status)
      .reduce((total, r) => total + r.totals.total, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          title="Invoices"
          subtitle="Bill organizations for event babysitting. Parent bookings are paid on the site and don't need one."
        />
        <div className="flex gap-2">
          <ButtonLink href="/admin/invoices/settings" variant="secondary">
            Invoice details
          </ButtonLink>
          <ButtonLink href="/admin/invoices/new">New invoice</ButtonLink>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-4">
        <Card>
          <p className="text-2xl font-bold">{moneyCents(sum("SENT"))}</p>
          <p className="text-sm text-slate-500">Awaiting payment</p>
        </Card>
        <Card>
          <p className="text-2xl font-bold">{moneyCents(sum("PAID"))}</p>
          <p className="text-sm text-slate-500">Paid, all time</p>
        </Card>
      </section>

      {rows.length === 0 ? (
        <EmptyState>
          No invoices yet. Add your business address and payment instructions
          under Invoice details, then create one.
        </EmptyState>
      ) : (
        <div className="space-y-2">
          {rows.map(({ invoice, totals }) => (
            <Link
              key={invoice.id}
              href={`/admin/invoices/${invoice.id}`}
              className="block"
            >
              <Card className="flex flex-wrap items-center gap-x-4 gap-y-1 hover:border-brand-teal/40">
                <span className="font-mono text-sm">
                  {invoiceRef(invoice.invoiceNumber)}
                </span>
                <span className="min-w-0 break-words font-medium">
                  {invoice.clientName}
                </span>
                <Badge color={INVOICE_STATUS[invoice.status].color}>
                  {INVOICE_STATUS[invoice.status].label}
                </Badge>
                <span className="text-sm text-slate-500">
                  {issueDateLabel(invoice.issueDate)}
                </span>
                <span className="ml-auto font-semibold">
                  {moneyCents(totals.total)}
                </span>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
