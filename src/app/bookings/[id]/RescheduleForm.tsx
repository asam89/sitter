"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import { buttonClass } from "@/components/ui";
import type { RescheduleState } from "@/lib/reschedule-actions";

// Admin: move a booking to a new time. The first submit shows what will change
// (time, price, any clash); "Confirm" applies it and tells both sides.
export function RescheduleForm({
  action,
  bookingId,
  currentStart,
  currentHours,
  paid,
  approved,
}: {
  action: (s: RescheduleState, fd: FormData) => Promise<RescheduleState>;
  bookingId: string;
  currentStart: string; // datetime-local value
  currentHours: number;
  paid: boolean;
  approved: boolean;
}) {
  const [state, formAction] = useFormState(action, {});
  const [startTime, setStartTime] = useState(currentStart);
  const [hours, setHours] = useState(String(currentHours));
  const preview = state.preview;

  if (state.done) {
    return (
      <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        {state.done}
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      {preview && <input type="hidden" name="confirm" value="1" />}
      <div className="flex flex-wrap gap-3">
        <label className="block text-sm">
          <span className="font-medium">New start</span>
          <input
            type="datetime-local"
            name="startTime"
            required
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            readOnly={!!preview}
            className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Hours</span>
          <input
            type="number"
            name="durationHours"
            min={1}
            max={12}
            required
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            readOnly={!!preview}
            className="mt-1 block w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
      </div>
      <p className="text-xs text-slate-500">
        Keeps the sitter, status, waiver and payment. The agreed hourly rate
        stays; time-based surcharges are recalculated for the new hours.
        {approved &&
          " The sitter has already approved: check they can make the new time first."}
        {paid && " Paid bookings can only move if the total stays the same."}
      </p>

      {state.error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {state.error}
        </p>
      )}

      {preview && (
        <div className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p>
            <strong>From:</strong> {preview.from}
          </p>
          <p>
            <strong>To:</strong> {preview.to}
          </p>
          <p>
            <strong>Total:</strong>{" "}
            {preview.priceChanged
              ? `${preview.oldTotal} → ${preview.newTotal}`
              : `${preview.newTotal} (unchanged)`}
          </p>
          {preview.overlap && <p>{preview.overlap}</p>}
          <p>The family and the sitter will be emailed / texted the new time.</p>
        </div>
      )}

      <div className="flex gap-2">
        <button type="submit" className={buttonClass("primary")}>
          {preview ? "Confirm new time" : "Review change"}
        </button>
        {preview && (
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={() => window.location.reload()}
          >
            Start over
          </button>
        )}
      </div>
    </form>
  );
}
