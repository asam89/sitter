"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClass } from "@/components/ui";
import { runAction } from "@/lib/run-action";
import type { ActionResult } from "@/lib/sitter-profile-actions";

// Admin: email (and text, where enabled) the parent a nudge to pay.
export function PaymentReminderButton({
  send,
  parentName,
  lastSent,
}: {
  send: () => Promise<ActionResult>;
  parentName: string;
  lastSent: string | null; // e.g. "Dec 3, 2026, 2:15 p.m. (2 sent)"
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  return (
    <div className="space-y-1">
      <button
        className={buttonClass("secondary")}
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Send ${parentName} a reminder to pay?`)) return;
          setResult(null);
          startTransition(async () => {
            const r = await runAction(send);
            setResult(r);
            if (r.ok) router.refresh();
          });
        }}
      >
        {pending ? "Sending…" : "Send payment reminder"}
      </button>
      {result?.ok && (
        <p className="text-sm text-emerald-700">Reminder sent.</p>
      )}
      {result && !result.ok && (
        <p role="alert" className="text-sm text-red-700">
          {result.error}
        </p>
      )}
      {lastSent && (
        <p className="text-xs text-slate-500">Last reminder: {lastSent}</p>
      )}
    </div>
  );
}
