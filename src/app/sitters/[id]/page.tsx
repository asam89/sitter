import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { Badge, ButtonLink, Card } from "@/components/ui";
import { dt, money, moneyHr, time } from "@/lib/format";
import { effectiveRate } from "@/lib/pricing";
import { CHECK_TYPE_LABEL, screeningState } from "@/lib/screening";
import { getBusinessSettings } from "@/lib/settings";
import { supportEmail } from "@/lib/booking-reminders";
import {
  firstName,
  isShareable,
  publicName,
  publicText,
  sitterSharePath,
  sitterShareUrl,
} from "@/lib/public-sitter";
import { publicArea } from "@/lib/areas";
import {
  allInHourly,
  bookableSlots,
  CALENDAR_DAYS,
  clashes,
  coveringSlot,
  estimateFor,
  liveBookings,
} from "@/lib/sitter-search";
import {
  gated,
  localInputValue,
  parsePrefill,
  withPrefill,
  type Prefill,
} from "@/lib/request-prefill";
import { getSession } from "@/lib/session";
import { OG_IMAGE_PATH, SITE_NAME, SITE_URL } from "@/lib/site";
import { ABOUT_TEXT_FIELDS, hasAbout } from "@/lib/sitter-about";
import { formatAboutValue } from "@/lib/sitter-about-format";

export const dynamic = "force-dynamic";

// Checks a family may see by type only: never the document, issuer or dates.
const PUBLIC_CHECKS = [
  "VULNERABLE_SECTOR",
  "POLICE_RECORD",
  "CPR",
  "FIRST_AID",
] as const;

const loadSitter = cache(async (id: string) => {
  const sp = await prisma.sitterProfile.findUnique({
    where: { id },
    select: {
      id: true,
      bio: true,
      city: true,
      photoPath: true,
      age: true,
      education: true,
      experience: true,
      agesCaredFor: true,
      languages: true,
      activities: true,
      isListed: true,
      listingPaused: true,
      publicSearch: true,
      photoPublic: true,
      showNeighbourhood: true,
      homeFsa: true,
      listedPayRate: true,
      baseRate: true,
      vettedAt: true,
      userId: true,
      user: { select: { name: true, suspended: true } },
    },
  });
  return sp && isShareable(sp) ? sp : null;
});

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const sp = await loadSitter(params.id);
  if (!sp) return { robots: { index: false, follow: false } };
  const name = publicName(sp.user.name);
  const title = `${name}, babysitter in ${publicArea(sp)}`;
  const description =
    (sp.bio && publicText(sp.bio, sp.user.name).slice(0, 160)) ||
    `${firstName(sp.user.name)} is interviewed and vetted by Ri'aya Babysitters.`;
  const hasPhoto = Boolean(sp.photoPath) && sp.photoPublic;
  const image = hasPhoto ? `/api/sitter/${sp.id}/photo` : OG_IMAGE_PATH;
  return {
    title,
    description,
    // Search engines follow the sitter's own choice; the link itself keeps
    // working for families Ri'aya sends it to.
    robots: { index: sp.publicSearch, follow: sp.publicSearch },
    alternates: { canonical: sitterSharePath(sp.id) },
    openGraph: {
      type: "profile",
      siteName: SITE_NAME,
      title,
      description,
      url: sitterSharePath(sp.id),
      images: [{ url: image }],
    },
    twitter: {
      card: hasPhoto ? "summary" : "summary_large_image",
      title,
      description,
    },
  };
}

export default async function SitterPublicProfile({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const sp = await loadSitter(params.id);
  if (!sp) notFound();

  const now = new Date();
  const [checks, reviews, openSlots, settings, session, booked] = await Promise.all([
    prisma.sitterScreening.findMany({
      where: {
        sitterUserId: sp.userId,
        status: "VERIFIED",
        checkType: { in: [...PUBLIC_CHECKS] },
      },
      select: { checkType: true, status: true, renewBy: true },
    }),
    prisma.review.findMany({
      where: { subjectId: sp.userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        rating: true,
        comment: true,
        author: { select: { name: true } },
      },
    }),
    prisma.availabilitySlot.findMany({
      where: {
        sitterProfileId: sp.id,
        status: "OPEN",
        startTime: { gt: now },
      },
      orderBy: { startTime: "asc" },
      select: { id: true, startTime: true, endTime: true },
    }),
    getBusinessSettings(),
    getSession(),
    liveBookings([sp.userId], now),
  ]);

  // Signed-in people see her full name; everyone else, and search engines,
  // first name and last initial, with contact details kept out of her bio.
  const signedIn = Boolean(session?.user);
  const isParent = session?.user?.role === "PARENT";
  const name = signedIn ? sp.user.name : publicName(sp.user.name);
  const show = (text: string) =>
    signedIn ? text : publicText(text, sp.user.name);
  const hasPhoto = Boolean(sp.photoPath) && (sp.photoPublic || signedIn);

  const clash = booked.get(sp.userId);
  const slots = bookableSlots(openSlots, settings.minBookingHours, now).filter(
    (s) => !clashes(clash, s.startTime.getTime(), s.endTime.getTime()),
  );
  // What they searched for, if they came from search.
  const prefill = parsePrefill(searchParams);
  const children = prefill.children ?? 1;
  const wanted = prefill.start ? new Date(prefill.start) : null;
  const wantedSlot =
    wanted &&
    prefill.hours &&
    wanted > now &&
    !clashes(
      clash,
      wanted.getTime(),
      wanted.getTime() + prefill.hours * 3_600_000,
    )
      ? coveringSlot(openSlots, wanted, prefill.hours, settings.minBookingHours)
      : null;
  const rate = effectiveRate(sp);
  const hourly = allInHourly(rate, settings, children);
  const estimate =
    wantedSlot && wanted && prefill.hours
      ? estimateFor(rate, settings, wanted, prefill.hours, children, now)
      : null;
  const bookHref = (slotId: string, p: Prefill) =>
    gated(withPrefill(`/parent/book/${slotId}`, p), isParent);
  const personSchema = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: publicName(sp.user.name),
    jobTitle: "Babysitter",
    url: sitterShareUrl(sp.id),
    worksFor: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    ...(sp.photoPath && sp.photoPublic
      ? { image: `${SITE_URL}/api/sitter/${sp.id}/photo` }
      : {}),
  };

  const verified = PUBLIC_CHECKS.filter((t) =>
    checks.some((c) => c.checkType === t && screeningState(c, now).current),
  );
  const avg =
    reviews.length > 0
      ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
      : null;
  const first = firstName(sp.user.name);
  const email = supportEmail(settings);
  const since = sp.vettedAt.toLocaleDateString("en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "America/Toronto",
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {sp.publicSearch && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            // Names are user-entered: never let one close the script tag.
            __html: JSON.stringify(personSchema).replace(/</g, "\\u003c"),
          }}
        />
      )}
      <Card className="text-center">
        {hasPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/sitter/${sp.id}/photo`}
            alt={`${name}, Ri'aya babysitter`}
            className="mx-auto h-32 w-32 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="mx-auto flex h-32 w-32 items-center justify-center rounded-full bg-brand-teal text-4xl font-semibold text-white"
          >
            {first.charAt(0).toUpperCase()}
          </span>
        )}
        <h1 className="mt-4 text-2xl font-bold text-brand-ink">
          {name}
        </h1>
        <p className="text-sm text-brand-teal-light">
          Ri&apos;aya babysitter · {publicArea(sp)} · vetted since{" "}
          {since}
        </p>
        <p className="mt-2 text-lg font-semibold text-brand-ink">
          {moneyHr(hourly)}
          {children > 1 && (
            <span className="text-sm font-normal text-brand-teal-light">
              {" "}
              for {children} children
            </span>
          )}
        </p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Badge color="green">Interviewed by Ri&apos;aya</Badge>
          {verified.map((t) => (
            <Badge key={t} color="green">
              {CHECK_TYPE_LABEL[t]} verified
            </Badge>
          ))}
          {avg !== null && (
            <Badge color="indigo">
              {avg.toFixed(1)}★ from {reviews.length} famil
              {reviews.length === 1 ? "y" : "ies"}
            </Badge>
          )}
        </div>
      </Card>

      {(sp.bio || hasAbout(sp)) && (
        <Card>
          <h2 className="mb-2 font-semibold">About {first}</h2>
          {sp.bio && (
            <p className="whitespace-pre-line text-sm text-slate-700">
              {show(sp.bio)}
            </p>
          )}
          {hasAbout(sp) && (
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              {/* Some sitters are teenagers: ages are for signed-in families. */}
              {signedIn && sp.age !== null && (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">
                    Age
                  </dt>
                  <dd className="text-sm text-slate-700">{sp.age}</dd>
                </div>
              )}
              {ABOUT_TEXT_FIELDS.filter((f) => sp[f.key]).map((f) => (
                <div key={f.key} className={f.multiline ? "sm:col-span-2" : ""}>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">
                    {f.label}
                  </dt>
                  <dd className="whitespace-pre-line text-sm text-slate-700">
                    {show(formatAboutValue(f.key, sp[f.key]) ?? "")}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      )}

      {reviews.some((r) => r.comment) && (
        <Card>
          <h2 className="mb-2 font-semibold">What families say</h2>
          <ul className="space-y-3">
            {reviews
              .filter((r) => r.comment)
              .map((r) => (
                <li key={r.id} className="text-sm text-slate-700">
                  <span className="font-medium">{r.rating}★</span> &ldquo;
                  {r.comment}
                  &rdquo;{" "}
                  <span className="text-slate-500">
                    ·{" "}
                    {signedIn ? firstName(r.author.name) : "A Ri'aya family"}
                  </span>
                </li>
              ))}
          </ul>
        </Card>
      )}

      <Availability
        first={first}
        slots={slots}
        now={now}
        bookHref={(slot) =>
          bookHref(slot.id, {
            start: localInputValue(slot.startTime),
            children: prefill.children,
            ages: prefill.ages,
          })
        }
      />

      <Card className="space-y-3 text-center">
        {wantedSlot && wanted && estimate ? (
          <>
            <p className="text-sm text-slate-700">
              {first} is open {dt(wanted)} for {estimate.hours} hours:{" "}
              <strong>{money(estimate.total)}</strong> for {children} child
              {children === 1 ? "" : "ren"}
              {estimate.shortNotice ? ", short-notice add-on included" : ""}.
            </p>
            <ButtonLink href={bookHref(wantedSlot.id, prefill)}>
              Request {first}
            </ButtonLink>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-700">
              {wanted
                ? `${first} isn't open for the time you searched. `
                : slots.length > 0
                  ? `Pick one of ${first}'s open times above, or ask for another time. `
                  : `${first} has no open times right now. `}
              Post a request and every sitter on our team sees it.
            </p>
            <ButtonLink
              href={gated(
                withPrefill("/parent/requests/new", prefill),
                isParent,
              )}
              variant={slots.length > 0 ? "secondary" : "primary"}
            >
              Post a request
            </ButtonLink>
          </>
        )}
        <p className="text-xs text-slate-500">
          The sitter confirms your request before you pay.
        </p>
        <p className="text-xs text-slate-500">
          Want to meet {first} before booking? Email{" "}
          <a href={`mailto:${email}`} className="font-medium text-brand-coral">
            {email}
          </a>{" "}
          and we&apos;ll set it up.
        </p>
      </Card>
    </div>
  );
}

const dayName = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  month: "short",
  day: "numeric",
});

// The next four weeks at a glance, then the hours behind each open day. A day
// she hasn't opened and a day she's booked look the same on purpose: nobody
// needs to know when she's working.
function Availability({
  first,
  slots,
  now,
  bookHref,
}: {
  first: string;
  slots: { id: string; startTime: Date; endTime: Date }[];
  now: Date;
  bookHref: (slot: { id: string; startTime: Date }) => string;
}) {
  const days = Array.from({ length: CALENDAR_DAYS }, (_, i) => {
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const to = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + i + 1,
    );
    return {
      from,
      slots: slots.filter((s) => s.startTime >= from && s.startTime < to),
    };
  });
  const open = days.filter((d) => d.slots.length > 0);
  return (
    <Card>
      <h2 className="font-semibold">{first}&apos;s next four weeks</h2>
      <ol className="mt-3 grid grid-cols-7 gap-1 text-center text-xs">
        {days.map((d) => {
          const free = d.slots.length > 0;
          return (
            <li
              key={d.from.toISOString()}
              aria-label={`${dayName.format(d.from)}: ${free ? "open" : "not open"}`}
              className={
                free
                  ? "rounded-md bg-brand-teal py-1.5 font-semibold text-white"
                  : "rounded-md bg-slate-100 py-1.5 text-slate-500"
              }
            >
              <span className="block">
                {d.from.toLocaleDateString("en-CA", { weekday: "narrow" })}
              </span>
              <span className="block">{d.from.getDate()}</span>
            </li>
          );
        })}
      </ol>
      {open.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">
          No open times posted in the next four weeks.
        </p>
      ) : (
        <details className="mt-3 text-sm" open={open.length <= 5}>
          <summary className="cursor-pointer font-medium text-brand-teal">
            Open hours
          </summary>
          <ul className="mt-2 space-y-2">
            {open.map((d) => (
              <li
                key={d.from.toISOString()}
                className="flex flex-wrap items-center gap-2"
              >
                <span className="w-28 shrink-0 text-slate-600">
                  {dayName.format(d.from)}
                </span>
                {d.slots.map((s) => (
                  <Link
                    key={s.id}
                    href={bookHref(s)}
                    rel="nofollow"
                    className="rounded-lg border border-slate-300 px-3 py-1 hover:border-brand-teal hover:bg-brand-cream"
                  >
                    {time(s.startTime)} – {time(s.endTime)}
                  </Link>
                ))}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
