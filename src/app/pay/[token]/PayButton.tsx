"use client";

import { useFormState, useFormStatus } from "react-dom";
import { buttonClass } from "@/components/ui";
import { payInvoiceByCard } from "@/lib/invoice-actions";

function Submit({ total }: { total: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${buttonClass()} w-full`}>
      {pending ? "Opening secure payment…" : `Pay ${total} by card`}
    </button>
  );
}

export function PayButton({ token, total }: { token: string; total: string }) {
  const [state, action] = useFormState(payInvoiceByCard.bind(null, token), {});
  return (
    <form action={action} className="space-y-3">
      <Submit total={total} />
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}
