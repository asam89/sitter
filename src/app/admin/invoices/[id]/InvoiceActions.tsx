"use client";

import { useState, useTransition } from "react";
import type { InvoiceStatus } from "@prisma/client";
import { buttonClass } from "@/components/ui";
import {
  copyInvoice,
  emailInvoice,
  markInvoicePaid,
  markInvoiceSent,
  markInvoiceUnpaid,
  voidInvoice,
} from "@/lib/invoice-actions";
import type { ActionResult } from "@/lib/sitter-profile-actions";
import { runAction } from "@/lib/run-action";

export function InvoiceActions({
  id,
  status,
  updatedAt,
  clientEmail,
  blocker,
  total,
  paidByCard,
}: {
  id: string;
  status: InvoiceStatus;
  updatedAt: string;
  clientEmail: string | null;
  blocker: string | null;
  total: string;
  paidByCard: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const run = (
    call: () => Promise<ActionResult | undefined>,
    ok: string,
    confirm?: string,
  ) => {
    if (confirm && !window.confirm(confirm)) return;
    setError(null);
    setDone(null);
    startTransition(async () => {
      const result = await runAction(call);
      if (result.ok) setDone(ok);
      else setError(result.error ?? "That didn't go through. Try again.");
    });
  };

  const canSend = status === "DRAFT" && !blocker;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        {status === "DRAFT" && (
          <>
            <button
              type="button"
              disabled={pending || !canSend || !clientEmail}
              className={buttonClass()}
              onClick={() =>
                run(
                  () => emailInvoice(id, updatedAt),
                  `Emailed to ${clientEmail}.`,
                  `Email this invoice for ${total} to ${clientEmail}? You can't edit it afterwards.`,
                )
              }
            >
              Email to client
            </button>
            <button
              type="button"
              disabled={pending || !canSend}
              className={buttonClass("secondary")}
              onClick={() =>
                run(
                  () => markInvoiceSent(id, updatedAt),
                  "Marked as sent. Download the final PDF to send it.",
                  "Finalize this invoice so you can send it yourself? Nothing is emailed, and you can't edit it afterwards.",
                )
              }
            >
              I&apos;ll send it myself
            </button>
          </>
        )}
        {status === "SENT" && (
          <>
            <label className="text-xs text-slate-600">
              Payment note (optional)
              <input
                value={note}
                maxLength={200}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e-Transfer reference"
                className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={pending}
              className={buttonClass()}
              onClick={() => run(() => markInvoicePaid(id, note), "Marked as paid.")}
            >
              Mark paid {total}
            </button>
            {clientEmail && (
              <button
                type="button"
                disabled={pending}
                className={buttonClass("secondary")}
                onClick={() =>
                  run(
                    () => emailInvoice(id, updatedAt),
                    `Emailed to ${clientEmail}.`,
                    `Email this invoice to ${clientEmail}?`,
                  )
                }
              >
                Email to client
              </button>
            )}
          </>
        )}
        {status === "PAID" && !paidByCard && (
          <button
            type="button"
            disabled={pending}
            className={buttonClass("secondary")}
            onClick={() =>
              run(
                () => markInvoiceUnpaid(id),
                "Back to awaiting payment.",
                "Mark this invoice as not paid?",
              )
            }
          >
            Undo payment
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          className={buttonClass("secondary")}
          onClick={() => {
            setError(null);
            // Not through runAction: success is a redirect to the new draft.
            startTransition(async () => {
              const result = await copyInvoice(id).catch(() => null);
              if (result && !result.ok) setError(result.error ?? "Couldn't copy this invoice.");
            });
          }}
        >
          Make a copy
        </button>
        {(status === "DRAFT" || status === "SENT") && (
          <button
            type="button"
            disabled={pending}
            className={buttonClass("secondary")}
            onClick={() =>
              run(
                () => voidInvoice(id),
                "Voided.",
                status === "SENT"
                  ? "Void this invoice? The client isn't told automatically, and this can't be undone."
                  : "Void this draft? This can't be undone.",
              )
            }
          >
            Void
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {done && !error && (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          {done}
        </p>
      )}
    </div>
  );
}
