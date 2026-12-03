"use client";

import { useFormState } from "react-dom";
import { Card, ButtonLink, buttonClass } from "@/components/ui";
import type { BookingChangeState } from "@/lib/booking-change-actions";

export function EditRequestForm({
  action,
  requestId,
  startTime,
  minStartTime,
  durationHours,
  minHours,
  numberOfChildren,
  childrenAgeRange,
  notes,
}: {
  action: (
    state: BookingChangeState,
    fd: FormData,
  ) => Promise<BookingChangeState>;
  requestId: string;
  startTime: string;
  minStartTime: string;
  durationHours: number;
  minHours: number;
  numberOfChildren: number;
  childrenAgeRange: string;
  notes: string;
}) {
  const [state, formAction] = useFormState(action, {});
  const input =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

  return (
    <Card>
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="requestId" value={requestId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Date &amp; start time
            <input
              type="datetime-local"
              name="startTime"
              required
              min={minStartTime}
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
            Children&apos;s age range
            <input
              name="childrenAgeRange"
              required
              maxLength={40}
              defaultValue={childrenAgeRange}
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
        </div>
        <label className="block text-sm font-medium">
          Notes for sitters (optional)
          <textarea
            name="notes"
            rows={2}
            maxLength={1000}
            defaultValue={notes}
            className={input}
          />
        </label>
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
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonClass()}>
            Save changes
          </button>
          <ButtonLink href="/parent" variant="secondary">
            Back to dashboard
          </ButtonLink>
        </div>
      </form>
    </Card>
  );
}
