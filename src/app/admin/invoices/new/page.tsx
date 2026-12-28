import { requireRole } from "@/lib/session";
import { PageTitle } from "@/components/ui";
import { saveInvoice } from "@/lib/invoice-actions";
import { todayInToronto } from "@/lib/invoice-totals";
import { InvoiceForm } from "../InvoiceForm";

export const dynamic = "force-dynamic";

export default async function NewInvoicePage() {
  await requireRole("ADMIN");
  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle
        title="New invoice"
        subtitle="It's saved as a draft. Nothing goes to the client until you send it."
      />
      <InvoiceForm
        action={saveInvoice.bind(null, null)}
        initial={{
          issueDate: todayInToronto(),
          paymentTerms: "On receipt",
          clientName: "",
          clientContact: "",
          clientEmail: "",
          clientAddress: "",
          project: "",
          summary: "",
          notes: "",
          hstPercent: "0",
          allowCard: true,
          lines: [
            { description: "", details: "", quantity: "1", hours: "", rate: "", cost: "" },
          ],
        }}
      />
    </div>
  );
}
