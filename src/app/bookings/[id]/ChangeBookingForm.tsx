"use client";

import { useFormState } from "react-dom";
import { buttonClass } from "@/components/ui";
import type { BookingChangeState } from "@/lib/booking-change-actions";

export function ChangeBookingForm({
  action,
  bookingId,
  startTime,
  durationHours,
  numberOfChildren,
  childrenAgeRange,
  minHours,
  availableFrom,
  availableUntil,
  sitterName,
  pricingNote,
}: {
  action: (
    state: BookingChangeState,
    fd: FormData,
  ) => Promise<BookingChangeState>;
  bookingId: string;
  // datetime-local values ("YYYY-MM-DDTHH:mm", Toronto time).
  startTime: string;
  durationHours: number;
  numberOfChildren: number;
  childrenAgeRange: string;
  minHours: number;
  availableFrom: string;
  availableUntil: string;
  sitterName: string;
  pricingNote: string;
}) {
  const [state, formAction] = useFormState(action, {});
  const input =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      <p className="text-sm text-slate-600">
        {sitterName} is available {availableFrom} to {availableUntil}. Pick a
        time inside those hours. {pricingNote}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Date &amp; start time
          <input
            type="datetime-local"
            name="startTime"
            required
            step={900}
            defaultValue={startTime}
            className={input}
          />
        </label>
        <label className="block text-sm font-medium">
          How many hours?
          <input
            type="number"
            name="durationHours"
            required
            min={minHours}
            max={12}
            defaultValue={durationHours}
            className={input}
          />
        </label>
        <label className="block text-sm font-medium">
          Number of children
          <input
            type="number"
            name="numberOfChildren"
            required
            min={1}
            max={10}
            defaultValue={numberOfChildren}
            className={input}
          />
        </label>
        <label className="block text-sm font-medium">
          Children&apos;s ages
          <input
            name="childrenAgeRange"
            required
            maxLength={40}
            defaultValue={childrenAgeRange}
            placeholder="e.g. 2, 5 and 7"
            className={input}
          />
        </label>
      </div>
      {state?.error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {state.error}
        </p>
      )}
      {state?.saved && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {state.saved}
        </p>
      )}
      <button type="submit" className={buttonClass("secondary")}>
        Save changes
      </button>
    </form>
  );
}
