"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClass } from "@/components/ui";
import { runAction } from "@/lib/run-action";
import type { ActionResult } from "@/lib/sitter-profile-actions";

type Listing = {
  homeFsa: string | null;
  serviceRadiusKm: number;
  publicSearch: boolean;
  listingPaused: boolean;
  photoPublic: boolean;
  showNeighbourhood: boolean;
};

// How a sitter appears in public search. Used on her dashboard and by Admin.
export function SearchListingForm({
  listing,
  action,
}: {
  listing: Listing;
  action: (fd: FormData) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const input =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
  const toggles = [
    {
      name: "publicSearch",
      on: listing.publicSearch,
      label: "Appear in public search",
      help: "Off: not in public search or search engines. Families with an account, and anyone with the profile link, still see the profile.",
    },
    {
      name: "photoPublic",
      on: listing.photoPublic,
      label: "Show photo to everyone",
      help: "Off: only people who are signed in see the photo.",
    },
    {
      name: "showNeighbourhood",
      on: listing.showNeighbourhood,
      label: "Show neighbourhood",
      help: "Off: only the city is shown.",
    },
    {
      name: "listingPaused",
      on: listing.listingPaused,
      label: "Pause my listing",
      help: "For holidays or a break. Families can't find or book you; your reviews, history and existing bookings stay.",
    },
  ];

  return (
    <form
      className="mt-4 space-y-4"
      action={(fd) =>
        start(async () => {
          setResult(null);
          const r = await runAction(() => action(fd));
          setResult(r);
          if (r.ok) router.refresh();
        })
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Start of postal code
          <input
            name="homeFsa"
            defaultValue={listing.homeFsa ?? ""}
            maxLength={7}
            placeholder="e.g. M1B"
            autoComplete="off"
            className={input}
          />
          <span className="mt-1 block text-xs font-normal text-slate-500">
            Only the first three characters are kept, and families never see
            them.
          </span>
        </label>
        <label className="block text-sm font-medium">
          How far you&apos;ll travel (km)
          <input
            type="number"
            name="serviceRadiusKm"
            required
            min={1}
            max={100}
            defaultValue={listing.serviceRadiusKm}
            className={input}
          />
        </label>
      </div>
      <div className="space-y-3">
        {toggles.map((t) => (
          <label key={t.name} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name={t.name}
              defaultChecked={t.on}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span>
              <span className="font-medium">{t.label}</span>
              <span className="block text-xs text-slate-500">{t.help}</span>
            </span>
          </label>
        ))}
      </div>
      {result &&
        (result.ok ? (
          <p role="status" className="text-sm text-emerald-700">
            Saved.
          </p>
        ) : (
          <p role="alert" className="text-sm text-red-600">
            {result.error}
          </p>
        ))}
      <button type="submit" disabled={pending} className={buttonClass()}>
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
