"use client";

import { useFormState, useFormStatus } from "react-dom";
import { buttonClass } from "@/components/ui";
import {
  reportExtraTime,
  type ExtraTimeFormState,
} from "@/lib/extra-time-actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass()}>
      {pending ? "Sending…" : "Send to the family"}
    </button>
  );
}

// Sitter (or Admin) enters when the session actually ended. The server works
// out what's billable; this form only explains the rule and the rate.
export function ExtraTimeReportForm({
  bookingId,
  bookedEndLabel,
  defaultEnd,
  minEnd,
  maxEnd,
  ruleText,
  hourlyLabel,
}: {
  bookingId: string;
  bookedEndLabel: string;
  defaultEnd: string;
  minEnd: string;
  maxEnd: string;
  ruleText: string;
  hourlyLabel: string;
}) {
  const [state, action] = useFormState<ExtraTimeFormState, FormData>(
    reportExtraTime,
    {},
  );
  const input =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

  if (state.saved) {
    return (
      <p
        role="status"
        className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
      >
        {state.saved}
      </p>
    );
  }

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      <p className="text-sm text-slate-600">
        The booking ended at {bookedEndLabel}. {ruleText} For this booking
        that&apos;s {hourlyLabel} to you.
      </p>
      <label className="block text-sm font-medium">
        When did you actually finish?
        <input
          type="datetime-local"
          name="actualEndTime"
          required
          step={300}
          min={minEnd}
          max={maxEnd}
          defaultValue={defaultEnd}
          className={input}
        />
      </label>
      <label className="block text-sm font-medium">
        Note for Ri&apos;aya (optional)
        <textarea
          name="sitterNote"
          rows={2}
          maxLength={500}
          placeholder="e.g. Parents called to say they were stuck in traffic."
          className={input}
        />
      </label>
      {state.error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {state.error}
        </p>
      )}
      <p className="text-xs text-slate-500">
        The family gets a friendly note with the amount and can pay by card
        or e-Transfer. You&apos;re paid your share once they do.
      </p>
      <Submit />
    </form>
  );
}
