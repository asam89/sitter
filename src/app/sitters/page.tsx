import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getBusinessSettings } from "@/lib/settings";
import { extraChildFeeLabel } from "@/lib/pricing";
import { searchAllowed } from "@/lib/rate-limit";
import { parseFsa } from "@/lib/areas";
import {
  logSearch,
  MAX_SEARCH_HOURS,
  parseSearch,
  searchSitters,
  type SearchFilters,
  type SitterCard,
} from "@/lib/sitter-search";
import {
  gated,
  localInputValue,
  param,
  withPrefill,
  type Prefill,
} from "@/lib/request-prefill";
import { sitterSharePath } from "@/lib/public-sitter";
import { dt, money, moneyHr, time } from "@/lib/format";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageTitle,
} from "@/components/ui";
import { NewsletterSignup } from "@/components/NewsletterSignup";
import { SearchForm } from "./SearchForm";
import { formatAges, formatLanguages } from "@/lib/sitter-about-format";

export const dynamic = "force-dynamic";

type Raw = Record<string, string | string[] | undefined>;

// Every filter combination points search engines back at the one page.
export const metadata: Metadata = {
  title: "Find a babysitter in the Greater Toronto Area",
  description:
    "See which vetted Ri'aya babysitters are free when you need one, near you, with the full price up front. No account needed to look.",
  alternates: { canonical: "/sitters" },
};

function prefillOf(f: SearchFilters): Prefill {
  return {
    start: f.start ? localInputValue(f.start) : undefined,
    hours: f.hours ?? undefined,
    children: f.children,
    ages: f.ages || undefined,
  };
}

function ResultCard({
  s,
  f,
  signedIn,
}: {
  s: SitterCard;
  f: SearchFilters;
  signedIn: boolean;
}) {
  const prefill = prefillOf(f);
  const profile = withPrefill(sitterSharePath(s.id), prefill);
  return (
    <Card className="flex h-full flex-col">
      <div className="flex gap-4">
        {s.hasPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/sitter/${s.id}/photo`}
            alt={`${s.name}, Ri'aya babysitter`}
            loading="lazy"
            width={64}
            height={64}
            className="h-16 w-16 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-teal text-xl font-semibold text-white"
          >
            {s.name.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold text-brand-ink">
              <Link href={profile} className="hover:text-brand-coral">
                {s.name}
              </Link>
            </h3>
            <p className="shrink-0 font-semibold text-brand-ink">
              {moneyHr(s.hourly)}
            </p>
          </div>
          <p className="text-sm text-brand-teal-light">
            {s.area}
            {s.distanceKm !== null && ` · about ${s.distanceKm} km away`}
          </p>
          {s.rating !== null && (
            <p className="text-sm text-slate-600">
              {s.rating.toFixed(1)}★ from {s.reviewCount} review
              {s.reviewCount === 1 ? "" : "s"}
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge color="green">Interviewed by Ri&apos;aya</Badge>
        {s.vulnerableSectorCheck && (
          <Badge color="green">Vulnerable sector check verified</Badge>
        )}
      </div>
      {(s.agesCaredFor || s.languages) && (
        <dl className="mt-3 space-y-1 text-sm text-slate-600">
          {s.agesCaredFor && (
            <div>
              <dt className="inline font-medium">Ages: </dt>
              <dd className="inline">{formatAges(s.agesCaredFor)}</dd>
            </div>
          )}
          {s.languages && (
            <div>
              <dt className="inline font-medium">Speaks: </dt>
              <dd className="inline">{formatLanguages(s.languages)}</dd>
            </div>
          )}
        </dl>
      )}
      <div className="mt-auto pt-4">
        {s.slotId && s.estimate ? (
          <>
            <p className="text-sm text-brand-ink">
              <strong>{money(s.estimate.total)}</strong> for {s.estimate.hours}{" "}
              hours with {f.children} child{f.children === 1 ? "" : "ren"}
            </p>
            {(s.estimate.shortNotice || s.estimate.lateHours) && (
              <p className="text-xs text-amber-800">
                Includes the{" "}
                {[
                  s.estimate.shortNotice ? "short-notice" : null,
                  s.estimate.lateHours ? "late-hours" : null,
                ]
                  .filter(Boolean)
                  .join(" and ")}{" "}
                add-on.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <ButtonLink
                href={gated(
                  withPrefill(`/parent/book/${s.slotId}`, prefill),
                  signedIn,
                )}
              >
                Request this sitter
              </ButtonLink>
              <ButtonLink href={profile} variant="secondary">
                View profile
              </ButtonLink>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              {s.nextOpen
                ? `Next open: ${dt(s.nextOpen)}`
                : "No open times posted right now"}
            </p>
            <div className="mt-3">
              <ButtonLink href={profile} variant="secondary">
                View profile
              </ButtonLink>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

export default async function FindASitterPage({
  searchParams,
}: {
  searchParams: Raw;
}) {
  // A full postal code is close to an address. Keep only the first half, out
  // of the link people share as well as our logs.
  const postal = param(searchParams, "postal");
  const fsa = parseFsa(postal);
  if (fsa && postal !== fsa) {
    const q = new URLSearchParams();
    for (const key of Object.keys(searchParams)) {
      const v = param(searchParams, key);
      if (v) q.set(key, key === "postal" ? fsa : v);
    }
    redirect(`/sitters?${q.toString()}`);
  }

  const h = headers();
  if (!searchAllowed(h)) {
    return (
      <EmptyState>
        That&apos;s a lot of searches in a short time. Wait a minute, then
        refresh this page.
      </EmptyState>
    );
  }

  const [settings, session] = await Promise.all([
    getBusinessSettings(),
    getSession(),
  ]);
  const { filters: f, errors } = parseSearch(searchParams, settings);
  const { free, others } = await searchSitters(f);
  if (errors.length === 0) {
    await logSearch(f, free.length, h.get("user-agent"));
  }
  const signedIn = session?.user?.role === "PARENT";
  const requestHref = gated(
    withPrefill("/parent/requests/new", prefillOf(f)),
    signedIn,
  );
  const when =
    f.start && f.hours
      ? `${dt(f.start)} to ${time(new Date(f.start.getTime() + f.hours * 3_600_000))}`
      : null;
  const near = f.place ? ` near ${f.place.label}` : "";

  return (
    <div className="space-y-8">
      <div>
        <PageTitle
          title="Find a sitter"
          subtitle="See who's free and what it costs. You only need an account when you send a request."
        />
        <Card>
          <SearchForm
            // Remount on a new search so the form always shows what was asked.
            key={JSON.stringify(searchParams)}
            values={{
              postal: f.where,
              date: param(searchParams, "date"),
              start: param(searchParams, "start"),
              hours: f.hours,
              children: f.children,
              ages: f.ages,
              language: f.language,
              maxRate: f.maxRate ? String(f.maxRate) : "",
            }}
            today={localInputValue(new Date()).slice(0, 10)}
            minHours={settings.minBookingHours}
            maxHours={MAX_SEARCH_HOURS}
          />
        </Card>
        {errors.map((e) => (
          <p
            key={e}
            role="alert"
            className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            {e}
          </p>
        ))}
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-brand-ink">
          {when
            ? `${free.length === 0 ? "No one is" : `${free.length} sitter${free.length === 1 ? " is" : "s are"}`} free ${when}${near}`
            : `Our sitters${near}`}
        </h2>
        {free.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {free.map((s) => (
              <ResultCard key={s.id} s={s} f={f} signedIn={signedIn} />
            ))}
          </div>
        ) : (
          <Card className="space-y-3">
            <p className="text-sm text-slate-700">
              {when
                ? "Sitters don't always post every hour they could work. Post your request and every sitter on our team sees it; the first one who's free picks it up. You pay nothing until then."
                : "No sitters match that search yet. Post a request and every sitter on our team sees it."}
            </p>
            <ButtonLink href={requestHref}>Post a request</ButtonLink>
          </Card>
        )}
      </section>

      {others.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold text-brand-ink">
              {when ? "Other sitters" : "A little further away"}
            </h2>
            <p className="mt-1 text-sm text-brand-teal-light">
              {when
                ? "Not open for that time, or outside the distance they usually travel."
                : "Outside the distance they usually travel."}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {others.map((s) => (
              <ResultCard
                key={s.id}
                // Out of her range: show her, but don't offer to book.
                s={{ ...s, slotId: null }}
                f={f}
                signedIn={signedIn}
              />
            ))}
          </div>
        </section>
      )}

      {free.length > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-brand-teal">
            Can&apos;t see the right person or time? Post a request and every
            sitter on our team can pick it up.
          </p>
          <ButtonLink href={requestHref} variant="secondary">
            Post a request
          </ButtonLink>
        </Card>
      )}

      {free.length === 0 && !session?.user && (
        <Card>
          <h2 className="font-semibold text-brand-ink">
            Hear when new sitters join
          </h2>
          <p className="mt-1 text-sm text-brand-teal-light">
            Get Ri&apos;aya news, including new sitters and availability.
          </p>
          <div className="mt-3 max-w-md">
            <NewsletterSignup source="sitter-search" />
          </div>
        </Card>
      )}

      <div className="space-y-1 text-xs text-slate-500">
        <p>
          Hourly prices are all-in for the number of children you choose
          {settings.extraChildFeeAmount > 0 &&
            ` (${extraChildFeeLabel(settings)})`}
          . Sessions starting within {settings.lastMinuteThresholdHours} hours
          carry a short-notice add-on, shown in the total. The sitter confirms
          your request before you pay.
        </p>
        <p>
          Distances are approximate, between neighbourhoods. Postal areas from{" "}
          <a href="https://www.geonames.org" className="underline">
            GeoNames
          </a>{" "}
          (CC BY 4.0).
        </p>
      </div>
    </div>
  );
}
