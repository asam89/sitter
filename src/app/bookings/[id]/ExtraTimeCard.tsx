"use client";

import { useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Badge, buttonClass } from "@/components/ui";
import { ActionButton } from "@/components/ActionButton";
import { CardPaymentFields } from "./CardPaymentFields";
import {
  adminCancelExtraTime,
  adminKeepExtraTime,
  adminMarkExtraTimePaid,
  adminMarkExtraTimeSitterPaid,
  chooseExtraTimeEtransfer,
  disputeExtraTime,
  finalizeExtraTimeCard,
  startExtraTimeCard,
  withdrawExtraTime,
  type ExtraTimeFormState,
} from "@/lib/extra-time-actions";
import {
  EXTRA_TIME_STATUS_COLOR,
  EXTRA_TIME_STATUS_LABEL,
  durationLabel,
  type ExtraTimeView,
} from "@/lib/extra-time";
import { dt, money, time } from "@/lib/format";

const FALLBACK =
  "That didn't go through. Refresh the page (you may need to log in again) and try once more.";

function DisputeSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={buttonClass("secondary")}
    >
      {pending ? "Sending…" : "Send to Ri'aya"}
    </button>
  );
}

// The family's side: pay by card, say they'll e-Transfer, or query it.
function ParentActions({
  r,
  bookingRefLabel,
  etransferEmail,
  publishableKey,
}: {
  r: ExtraTimeView;
  bookingRefLabel: string;
  etransferEmail: string | null;
  publishableKey: string | null;
}) {
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [dispute, disputeAction] = useFormState<ExtraTimeFormState, FormData>(
    disputeExtraTime,
    {},
  );
  const amount = money(r.totalAmount);

  if (dispute.saved) {
    return <p className="text-sm text-slate-600">{dispute.saved}</p>;
  }

  return (
    <div className="space-y-3">
      {clientSecret && publishableKey ? (
        <CardPaymentFields
          publishableKey={publishableKey}
          clientSecret={clientSecret}
          bookingId={r.id}
          amount={amount}
          onPaid={async (id) => {
            try {
              return (await finalizeExtraTimeCard(id)) ?? { error: FALLBACK };
            } catch {
              return { error: FALLBACK };
            }
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {publishableKey && (
            <button
              type="button"
              disabled={pending}
              className={buttonClass()}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  try {
                    const res = await startExtraTimeCard(r.id);
                    if (res?.clientSecret) setClientSecret(res.clientSecret);
                    else setError(res?.error ?? FALLBACK);
                  } catch {
                    setError(FALLBACK);
                  }
                })
              }
            >
              {pending ? "…" : `Pay ${amount} by card`}
            </button>
          )}
          {r.paymentMethod !== "ETRANSFER" && etransferEmail && (
            <ActionButton
              variant="secondary"
              action={() => chooseExtraTimeEtransfer(r.id)}
            >
              I&apos;ll send an e-Transfer
            </ActionButton>
          )}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {r.paymentMethod === "ETRANSFER" && etransferEmail && (
        <p className="rounded-lg bg-brand-cream px-3 py-2 text-sm text-brand-teal">
          Please send {amount} by Interac e-Transfer to{" "}
          <strong>{etransferEmail}</strong> with &quot;{bookingRefLabel} extra
          time&quot; in the message. We&apos;ll mark it paid when it arrives.
        </p>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-slate-600">
          Doesn&apos;t match what you remember?
        </summary>
        <form action={disputeAction} className="mt-2 space-y-2">
          <input type="hidden" name="requestId" value={r.id} />
          <textarea
            name="parentNote"
            rows={3}
            required
            maxLength={1000}
            placeholder="e.g. We were home by 11:30."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          {dispute.error && (
            <p role="alert" className="text-sm text-red-700">
              {dispute.error}
            </p>
          )}
          <p className="text-xs text-slate-500">
            Nothing is due while Ri&apos;aya looks into it.
          </p>
          <DisputeSubmit />
        </form>
      </details>
    </div>
  );
}

export function ExtraTimeCard({
  r,
  role,
  sitterFirst,
  bookedEndLabel,
  bookingRefLabel,
  etransferEmail,
  publishableKey,
}: {
  r: ExtraTimeView;
  role: "PARENT" | "SITTER" | "ADMIN";
  sitterFirst: string;
  bookedEndLabel: string;
  bookingRefLabel: string;
  etransferEmail: string | null;
  publishableKey: string | null;
}) {
  const open = r.status === "PENDING" || r.status === "DISPUTED";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Extra time</h2>
        <Badge color={EXTRA_TIME_STATUS_COLOR[r.status]}>
          {EXTRA_TIME_STATUS_LABEL[r.status]}
        </Badge>
      </div>
      <p className="text-sm text-slate-700">
        The booking was until {bookedEndLabel}, and {sitterFirst} finished at{" "}
        {time(r.actualEndTime)}: {durationLabel(r.billedMinutes)} of extra
        care.{" "}
        {role === "SITTER" ? (
          <>
            You earn <strong>{money(r.sitterAmount)}</strong> for it.
          </>
        ) : (
          <>
            Extra time: <strong>{money(r.totalAmount)}</strong>.
          </>
        )}
      </p>

      {role === "ADMIN" && (
        <dl className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-600">
              Reported {dt(r.createdAt)} · {r.extraMinutes} min over
            </dt>
            <dd>{r.billedMinutes} min billed</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Sitter</dt>
            <dd>{money(r.sitterAmount)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Ri&apos;aya</dt>
            <dd>{money(r.platformFeeAmount)}</dd>
          </div>
          <div className="flex justify-between font-semibold">
            <dt>Family pays</dt>
            <dd>{money(r.totalAmount)}</dd>
          </div>
          {r.paymentMethod && (
            <div className="flex justify-between text-slate-600">
              <dt>Method</dt>
              <dd>{r.paymentMethod === "CARD" ? "Card" : "e-Transfer"}</dd>
            </div>
          )}
        </dl>
      )}

      {(role === "ADMIN" || role === "SITTER") && r.sitterNote && (
        <p className="text-sm text-slate-600">
          Sitter&apos;s note: {r.sitterNote}
        </p>
      )}
      {role === "ADMIN" && r.parentNote && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          Family&apos;s note: {r.parentNote}
        </p>
      )}

      {role === "PARENT" && r.status === "PENDING" && (
        <ParentActions
          r={r}
          bookingRefLabel={bookingRefLabel}
          etransferEmail={etransferEmail}
          publishableKey={publishableKey}
        />
      )}
      {role === "PARENT" && r.status === "DISPUTED" && (
        <p className="text-sm text-slate-600">
          Thank you for your note. Nothing is due while Ri&apos;aya looks into
          it, and we&apos;ll be in touch.
        </p>
      )}
      {r.status === "PAID" && r.paidAt && (
        <p className="text-sm text-emerald-700">
          Paid {dt(r.paidAt)}.
          {role === "PARENT" && " Thank you!"}
          {role !== "PARENT" &&
            (r.sitterPaidAt
              ? ` Sitter paid ${dt(r.sitterPaidAt)}${r.sitterPaidNote ? ` (${r.sitterPaidNote})` : ""}.`
              : " Sitter's share not sent yet.")}
        </p>
      )}

      {role === "SITTER" && open && (
        <ActionButton
          variant="secondary"
          action={() => withdrawExtraTime(r.id)}
          confirm="Withdraw this extra time? The family will be told nothing is due."
        >
          Withdraw
        </ActionButton>
      )}

      {role === "ADMIN" && (
        <div className="flex flex-wrap items-end gap-2">
          {r.status === "DISPUTED" && (
            <ActionButton action={() => adminKeepExtraTime(r.id)}>
              Keep it and ask the family again
            </ActionButton>
          )}
          {open && (
            <ActionButton
              variant="secondary"
              action={() => adminMarkExtraTimePaid(r.id)}
              confirm="Record that the family paid this (e-Transfer or cash)?"
            >
              Record payment received
            </ActionButton>
          )}
          {open && (
            <ActionButton
              variant="secondary"
              action={() => adminCancelExtraTime(r.id)}
              confirm="Cancel this extra time? The family will be told nothing is due."
            >
              Cancel it
            </ActionButton>
          )}
          {r.status === "PAID" && !r.sitterPaidAt && (
            <form
              action={adminMarkExtraTimeSitterPaid}
              className="flex flex-wrap items-end gap-2"
            >
              <input type="hidden" name="requestId" value={r.id} />
              <label className="text-sm font-medium">
                Sitter payment reference
                <input
                  name="note"
                  maxLength={200}
                  placeholder="e-Transfer ref"
                  className="mt-1 block w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <button type="submit" className={buttonClass("secondary")}>
                Mark sitter paid {money(r.sitterAmount)}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
