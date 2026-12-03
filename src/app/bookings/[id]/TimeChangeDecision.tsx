"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClass } from "@/components/ui";
import { runAction } from "@/lib/run-action";
import type { DecisionResult } from "@/lib/reschedule-actions";

// Accept / decline buttons for a parent's pending time change (sitter, Admin).
export function TimeChangeDecision({
  accept,
  decline,
}: {
  accept: () => Promise<DecisionResult>;
  decline: () => Promise<DecisionResult>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (call: () => Promise<DecisionResult>, ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    setError(null);
    startTransition(async () => {
      const r = await runAction(call);
      if (!r.ok) setError(r.error ?? "That didn't go through.");
      else router.refresh();
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button
          className={buttonClass("primary")}
          disabled={pending}
          onClick={() => run(accept)}
        >
          {pending ? "…" : "Accept new time"}
        </button>
        <button
          className={buttonClass("secondary")}
          disabled={pending}
          onClick={() =>
            run(decline, "Decline? The booking stays at its current time.")
          }
        >
          Decline
        </button>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </p>
      )}
    </div>
  );
}
