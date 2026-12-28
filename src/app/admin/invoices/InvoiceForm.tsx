"use client";

import { useRef, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Card, buttonClass } from "@/components/ui";
import type { InvoiceFormState } from "@/lib/invoice-actions";
import {
  MAX_INVOICE_LINES,
  invoiceTotals,
  moneyCents,
} from "@/lib/invoice-totals";

export type LineValues = {
  description: string;
  details: string;
  quantity: string;
  hours: string;
  rate: string;
  cost: string;
};

export type InvoiceValues = {
  issueDate: string;
  paymentTerms: string;
  clientName: string;
  clientContact: string;
  clientEmail: string;
  clientAddress: string;
  project: string;
  summary: string;
  notes: string;
  hstPercent: string;
  allowCard: boolean;
  lines: LineValues[];
};

const EMPTY_LINE: LineValues = {
  description: "",
  details: "",
  quantity: "",
  hours: "",
  rate: "",
  cost: "",
};

const input =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal";
const label = "block text-sm font-medium";

// Preview only: half-typed values count as 0. The server checks every value
// properly on save.
const number = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass()}>
      {pending ? "Saving…" : "Save draft"}
    </button>
  );
}

export function InvoiceForm({
  action,
  initial,
}: {
  action: (state: InvoiceFormState, fd: FormData) => Promise<InvoiceFormState>;
  initial: InvoiceValues;
}) {
  const [state, formAction] = useFormState(action, {});
  const nextKey = useRef(initial.lines.length);
  const [lines, setLines] = useState(() =>
    initial.lines.map((values, key) => ({ key, values })),
  );
  const [hst, setHst] = useState(initial.hstPercent);

  const setLine = (key: number, patch: Partial<LineValues>) =>
    setLines((all) =>
      all.map((l) =>
        l.key === key ? { ...l, values: { ...l.values, ...patch } } : l,
      ),
    );

  const totals = invoiceTotals(
    lines.map(({ values: v }) => ({
      quantity: number(v.quantity),
      hours: v.hours.trim() === "" ? null : number(v.hours),
      rateCents: Math.round(number(v.rate) * 100),
      costCents: v.cost.trim() === "" ? null : Math.round(number(v.cost) * 100),
    })),
    Math.round(number(hst) * 100),
  );

  return (
    <form action={formAction} className="space-y-6">
      <Card className="space-y-4">
        <h2 className="font-semibold">Client</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            Organization to bill
            <input name="clientName" required maxLength={200} defaultValue={initial.clientName} className={input} />
          </label>
          <label className={label}>
            Project or program (optional)
            <input name="project" maxLength={200} defaultValue={initial.project} className={input} />
          </label>
          <label className={label}>
            Contact name (optional)
            <input name="clientContact" maxLength={200} defaultValue={initial.clientContact} className={input} />
          </label>
          <label className={label}>
            Email for the invoice
            <input name="clientEmail" type="email" maxLength={200} defaultValue={initial.clientEmail} className={input} />
          </label>
        </div>
        <label className={label}>
          Billing address
          <textarea name="clientAddress" rows={2} maxLength={500} defaultValue={initial.clientAddress} className={input} />
        </label>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Invoice</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            Invoice date
            <input name="issueDate" type="date" required defaultValue={initial.issueDate} className={input} />
          </label>
          <label className={label}>
            Payment due
            <input name="paymentTerms" required maxLength={100} defaultValue={initial.paymentTerms} className={input} />
          </label>
        </div>
        <label className={label}>
          What it&apos;s for (optional)
          <textarea name="summary" rows={2} maxLength={500} defaultValue={initial.summary} placeholder="Babysitting at your event on January 2 and 3" className={input} />
        </label>
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="font-semibold">Lines</h2>
          <p className="text-sm text-slate-500">
            Add one line per event day. Leave hours blank for a flat item such
            as parking. &ldquo;You pay&rdquo; is only for your margin and never
            appears on the invoice.
          </p>
        </div>
        <input type="hidden" name="lines" value={JSON.stringify(lines.map((l) => l.values))} />
        {lines.map(({ key, values }, i) => (
          <fieldset key={key} className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">Line {i + 1}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>
                Description
                <input required maxLength={200} value={values.description} onChange={(e) => setLine(key, { description: e.target.value })} placeholder="Saturday, January 2, 11 AM to 3 PM" className={input} />
              </label>
              <label className={label}>
                Details (optional)
                <input maxLength={300} value={values.details} onChange={(e) => setLine(key, { details: e.target.value })} placeholder="Venue and address" className={input} />
              </label>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className={label}>
                Sitters or quantity
                <input required inputMode="numeric" value={values.quantity} onChange={(e) => setLine(key, { quantity: e.target.value })} className={input} />
              </label>
              <label className={label}>
                Paid hours each
                <input inputMode="decimal" value={values.hours} onChange={(e) => setLine(key, { hours: e.target.value })} className={input} />
              </label>
              <label className={label}>
                You charge ($)
                <input required inputMode="decimal" value={values.rate} onChange={(e) => setLine(key, { rate: e.target.value })} className={input} />
              </label>
              <label className={label}>
                You pay ($)
                <input inputMode="decimal" value={values.cost} onChange={(e) => setLine(key, { cost: e.target.value })} className={input} />
              </label>
            </div>
            {lines.length > 1 && (
              <button
                type="button"
                onClick={() => setLines((all) => all.filter((l) => l.key !== key))}
                className="mt-3 text-sm text-red-700 underline"
              >
                Remove line {i + 1}
              </button>
            )}
          </fieldset>
        ))}
        {lines.length < MAX_INVOICE_LINES && (
          <button
            type="button"
            // Event days usually share the same staffing, so carry it over.
            onClick={() =>
              setLines((all) => [
                ...all,
                {
                  key: nextKey.current++,
                  values: { ...(all[all.length - 1]?.values ?? EMPTY_LINE), description: "", details: "" },
                },
              ])
            }
            className={buttonClass("secondary")}
          >
            Add a line
          </button>
        )}
        <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
          <label className={label}>
            HST (%)
            <input name="hstPercent" inputMode="decimal" value={hst} onChange={(e) => setHst(e.target.value)} className={input} />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Leave at 0 unless you&apos;re registered for HST and it applies.
            </span>
          </label>
          <dl className="grid grid-cols-2 gap-y-1 text-sm [&>dd]:text-right">
            <dt>Subtotal</dt>
            <dd>{moneyCents(totals.subtotal)}</dd>
            <dt>HST</dt>
            <dd>{moneyCents(totals.hst)}</dd>
            <dt className="font-semibold">Client pays</dt>
            <dd className="font-semibold">{moneyCents(totals.total)}</dd>
            <dt className="text-slate-500">You pay out</dt>
            <dd className="text-slate-500">{moneyCents(totals.cost)}</dd>
            <dt className="text-slate-500">Ri&apos;aya keeps</dt>
            <dd className="text-slate-500">{moneyCents(totals.margin)}</dd>
          </dl>
        </div>
      </Card>

      <Card className="space-y-4">
        <label className="flex items-start gap-2 text-sm font-medium">
          <input name="allowCard" type="checkbox" defaultChecked={initial.allowCard} className="mt-1" />
          <span>
            Let the client pay by card
            <span className="block text-xs font-normal text-slate-500">
              Adds a secure payment link when you send it, and marks the invoice
              paid automatically. Stripe takes its fee out of what you receive.
            </span>
          </span>
        </label>
        <label className={label}>
          Notes on the invoice (optional)
          <textarea name="notes" rows={3} maxLength={1000} defaultValue={initial.notes} className={input} />
        </label>
      </Card>

      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <SaveButton />
    </form>
  );
}
