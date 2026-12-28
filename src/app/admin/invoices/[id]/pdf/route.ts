import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { renderInvoicePdf } from "@/lib/invoice-pdf";
import { payUrl } from "@/lib/invoice-payments";
import { invoiceRef } from "@/lib/invoice-totals";
import { getInvoiceSettings, sellerFor } from "@/lib/invoices";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  await requireRole("ADMIN");
  const invoice = await prisma.invoice.findUnique({
    where: { id: params.id },
    include: { lines: { orderBy: { position: "asc" } } },
  });
  if (!invoice) return new Response("Invoice not found", { status: 404 });
  const pdf = await renderInvoicePdf(
    invoice,
    sellerFor(invoice, await getInvoiceSettings()),
    payUrl(invoice),
  );
  const draft = invoice.status === "DRAFT" ? "-draft" : "";
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${invoiceRef(invoice.invoiceNumber)}${draft}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
