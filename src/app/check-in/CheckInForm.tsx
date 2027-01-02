"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, buttonClass } from "@/components/ui";
import { submitEventCheckIn, type CheckInResult } from "@/lib/event-check-in-actions";
import { EVENT_WAIVER_POINTS, MAX_CHECK_IN_CHILDREN } from "@/lib/event-waiver";
import { runAction } from "@/lib/run-action";

// text-base: iPhones zoom the page when a smaller input is focused.
const input =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base";
const label = "block text-sm font-medium";

export function CheckInForm() {
  const [children, setChildren] = useState([0]);
  const nextKey = useRef(1);
  const [startedAt, setStartedAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  useEffect(() => setStartedAt(String(Date.now())), []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    setError(null);
    const res: CheckInResult = await runAction(() => submitEventCheckIn(fd));
    if (!res.ok || !res.passPath) {
      setSaving(false);
      setError(res.error ?? "Something went wrong. Please see our staff.");
      return;
    }
    // Leave the button disabled: the passes page is on its way.
    router.replace(res.passPath);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="startedAt" value={startedAt} />
      {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="check-in-company">Company</label>
        <input id="check-in-company" name="company" tabIndex={-1} autoComplete="off" />
      </div>

      {children.map((key, i) => (
        <Card key={key} className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">
              {children.length > 1 ? `Child ${i + 1}` : "Your child"}
            </h2>
            {children.length > 1 && (
              <button
                type="button"
                className="text-sm underline"
                onClick={() => setChildren(children.filter((k) => k !== key))}
              >
                Remove
              </button>
            )}
          </div>
          <div className="flex gap-3">
            <label className={`${label} flex-1`}>
              Full name
              <input name={`child.${i}.name`} required maxLength={120} autoComplete="off" className={input} />
            </label>
            <label className={`${label} w-20`}>
              Age
              <input name={`child.${i}.age`} type="number" inputMode="numeric" min={0} max={17} required className={input} />
            </label>
          </div>
          <label className={label}>
            Allergies or medical needs
            <input name={`child.${i}.allergies`} required maxLength={500} placeholder="Write None if there are none" autoComplete="off" className={input} />
          </label>
        </Card>
      ))}
      {children.length < MAX_CHECK_IN_CHILDREN && (
        <button
          type="button"
          className={buttonClass("secondary")}
          onClick={() => setChildren([...children, nextKey.current++])}
        >
          + Add another child
        </button>
      )}

      <Card className="space-y-3">
        <h2 className="font-semibold">You</h2>
        <label className={label}>
          Parent or guardian name
          <input name="parentName" required minLength={2} maxLength={120} autoComplete="name" className={input} />
        </label>
        <label className={label}>
          Cell number
          <input name="parentPhone" type="tel" required maxLength={40} autoComplete="tel" className={input} />
        </label>
        <label className={label}>
          Email
          <input name="parentEmail" type="email" required maxLength={200} autoComplete="email" className={input} />
          <span className="mt-1 block text-xs font-normal text-brand-teal-light">
            We&apos;ll send your QR pass here, and a note each time your child is
            checked in or out.
          </span>
        </label>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Emergency contact, if we can&apos;t reach you</h2>
        <label className={label}>
          Name
          <input name="emergencyName" required minLength={2} maxLength={120} autoComplete="off" className={input} />
        </label>
        <label className={label}>
          Phone number
          <input name="emergencyPhone" type="tel" required maxLength={40} autoComplete="off" className={input} />
        </label>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Waiver</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {EVENT_WAIVER_POINTS.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <label className="flex items-start gap-3 font-medium">
          <input name="waiverAccepted" type="checkbox" required className="mt-1 h-5 w-5 shrink-0" />
          I have read and agree to this waiver. Ticking this box and entering my
          name above is my signature.
        </label>
      </Card>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={saving} className={`${buttonClass()} w-full py-3 text-base`}>
        {saving ? "Saving…" : "Get QR pass"}
      </button>
      <p className="text-xs text-brand-teal-light">
        Only Ri&apos;aya&apos;s team sees this, to care for your children.
        Phone numbers, emails and allergies are deleted 60 days after your last visit.
        We keep the signed waiver and the record of visits.
      </p>
    </form>
  );
}
