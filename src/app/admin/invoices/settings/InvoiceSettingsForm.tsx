"use client";

import { useFormState, useFormStatus } from "react-dom";
import { Card, buttonClass } from "@/components/ui";
import { saveInvoiceSettings } from "@/lib/invoice-actions";

const input =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal";
const label = "block text-sm font-medium";

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass()}>
      {pending ? "Saving…" : "Save"}
    </button>
  );
}

export function InvoiceSettingsForm({
  initial,
}: {
  initial: {
    businessName: string;
    address: string;
    email: string;
    paymentInstructions: string;
    hstNumber: string;
  };
}) {
  const [state, formAction] = useFormState(saveInvoiceSettings, {});
  return (
    <Card>
      <form action={formAction} className="space-y-4">
        <label className={label}>
          Legal business name
          <input name="businessName" required maxLength={200} defaultValue={initial.businessName} className={input} />
        </label>
        <label className={label}>
          Business address
          <textarea name="address" rows={3} maxLength={500} defaultValue={initial.address} className={input} />
        </label>
        <label className={label}>
          Email for questions
          <input name="email" type="email" maxLength={200} defaultValue={initial.email} className={input} />
        </label>
        <label className={label}>
          How to pay
          <textarea name="paymentInstructions" rows={3} maxLength={1000} defaultValue={initial.paymentInstructions} placeholder="Interac e-Transfer to…" className={input} />
        </label>
        <label className={label}>
          HST registration number (only if you&apos;re registered)
          <input name="hstNumber" maxLength={40} defaultValue={initial.hstNumber} className={input} />
        </label>
        {state?.error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {state.error}
          </p>
        )}
        {state?.ok && (
          <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
            {state.ok}
          </p>
        )}
        <SaveButton />
      </form>
    </Card>
  );
}
