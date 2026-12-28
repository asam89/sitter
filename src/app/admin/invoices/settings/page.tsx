import Link from "next/link";
import { requireRole } from "@/lib/session";
import { PageTitle } from "@/components/ui";
import { getInvoiceSettings } from "@/lib/invoices";
import { InvoiceSettingsForm } from "./InvoiceSettingsForm";

export const dynamic = "force-dynamic";

export default async function InvoiceSettingsPage() {
  await requireRole("ADMIN");
  const s = await getInvoiceSettings();
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/admin/invoices" className="text-sm underline">
        All invoices
      </Link>
      <div className="mt-2">
        <PageTitle
          title="Invoice details"
          subtitle="Who your invoices come from and how clients pay you. Sent invoices keep the details they went out with."
        />
      </div>
      <InvoiceSettingsForm
        initial={{
          businessName: s.businessName,
          address: s.address ?? "",
          email: s.email ?? "",
          paymentInstructions: s.paymentInstructions ?? "",
          hstNumber: s.hstNumber ?? "",
        }}
      />
    </div>
  );
}
