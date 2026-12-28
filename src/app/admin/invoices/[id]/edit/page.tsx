import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { PageTitle } from "@/components/ui";
import { saveInvoice } from "@/lib/invoice-actions";
import { invoiceRef } from "@/lib/invoice-totals";
import { InvoiceForm } from "../../InvoiceForm";

export const dynamic = "force-dynamic";

const dollars = (cents: number) => (cents / 100).toFixed(2);

export default async function EditInvoicePage({
  params,
}: {
  params: { id: string };
}) {
  await requireRole("ADMIN");
  const invoice = await prisma.invoice.findUnique({
    where: { id: params.id },
    include: { lines: { orderBy: { position: "asc" } } },
  });
  if (!invoice) notFound();
  if (invoice.status !== "DRAFT") redirect(`/admin/invoices/${invoice.id}`);

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title={`Edit ${invoiceRef(invoice.invoiceNumber)}`} />
      <InvoiceForm
        action={saveInvoice.bind(null, invoice.id)}
        initial={{
          issueDate: invoice.issueDate.toISOString().slice(0, 10),
          paymentTerms: invoice.paymentTerms,
          clientName: invoice.clientName,
          clientContact: invoice.clientContact ?? "",
          clientEmail: invoice.clientEmail ?? "",
          clientAddress: invoice.clientAddress ?? "",
          project: invoice.project ?? "",
          summary: invoice.summary ?? "",
          notes: invoice.notes ?? "",
          hstPercent: String(invoice.hstBasisPoints / 100),
          allowCard: invoice.allowCard,
          lines: invoice.lines.map((l) => ({
            description: l.description,
            details: l.details ?? "",
            quantity: String(l.quantity),
            hours: l.hours === null ? "" : String(Number(l.hours)),
            rate: dollars(l.rateCents),
            cost: l.costCents === null ? "" : dollars(l.costCents),
          })),
        }}
      />
    </div>
  );
}
