"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import { buttonClass } from "@/components/ui";
import type { RescheduleState } from "@/lib/reschedule-actions";

// Change a booking's time. Used by Admin (moves it now) and by the parent
// (moves it now, or asks the sitter if they've already confirmed). The first
// submit shows what will change; "Confirm" acts on it.
export function RescheduleForm({
  action,
  bookingId,
  currentStart,
  currentHours,
  note,
  confirmLabel,
}: {
  action: (s: RescheduleState, fd: FormData) => Promise<RescheduleState>;
  bookingId: string;
  currentStart: string; // datetime-local value
  currentHours: number;
  note: string;
  confirmLabel: string;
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
            step={3600}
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
      <p className="text-xs text-slate-500">{note}</p>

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
          {preview.clash && <p>{preview.clash}</p>}
          <p>{preview.outcome}</p>
        </div>
      )}

      <div className="flex gap-2">
        <button type="submit" className={buttonClass("primary")}>
          {preview ? confirmLabel : "Review change"}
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
