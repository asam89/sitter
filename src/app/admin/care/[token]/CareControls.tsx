"use client";

import { useState } from "react";
import { ButtonLink, buttonClass } from "@/components/ui";
import { checkChildIn, checkChildOut } from "@/lib/care-actions";
import { runAction } from "@/lib/run-action";

const big = `${buttonClass()} w-full py-5 text-xl`;

export function CareControls({
  token,
  name,
  parentName,
  active,
}: {
  token: string;
  name: string;
  parentName: string;
  active: boolean;
}) {
  const [handedTo, setHandedTo] = useState(parentName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function run(call: Parameters<typeof runAction>[0], message: string) {
    setBusy(true);
    setError(null);
    const res = await runAction(call);
    setBusy(false);
    if (res.ok) setDone(message);
    else setError(res.error ?? "Something went wrong. Try again.");
  }

  // Shown instead of the opposite button, so a double tap can't undo it.
  if (done) {
    return (
      <div className="space-y-4 text-center" role="status">
        <p className="text-2xl font-bold text-emerald-700">{done}</p>
        <ButtonLink href="/admin/care">Done</ButtonLink>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {active ? (
        <>
          <label className="block font-medium">
            Who is picking {name} up?
            <input
              value={handedTo}
              onChange={(e) => setHandedTo(e.target.value)}
              maxLength={120}
              autoComplete="off"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 text-lg"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            className={big}
            onClick={() =>
              run(
                () => checkChildOut(token, handedTo),
                `${name} is checked out`,
              )
            }
          >
            {busy ? "Saving…" : "Check out"}
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={busy}
          className={big}
          onClick={() =>
            run(() => checkChildIn(token), `${name} is checked in`)
          }
        >
          {busy ? "Saving…" : "Check in"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
