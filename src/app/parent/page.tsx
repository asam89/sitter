import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageTitle,
} from "@/components/ui";
import { BOOKING_STATUS_COLOR, bookingStage } from "@/lib/status";
import { dt, money, requestRef } from "@/lib/format";
import { getParentBookingEligibility, LEVEL_LABEL } from "@/lib/verification";
import { cancelBookingRequest } from "@/lib/actions";
import { optInToNewsletter } from "@/lib/newsletter-actions";
import { NEWSLETTER_CONSENT_TEXT } from "@/lib/consent";
import { ActionButton } from "@/components/ActionButton";

export const dynamic = "force-dynamic";

export default async function ParentDashboard() {
  const user = await requireRole("PARENT");
  const [bookings, eligibility, openRequests, account] = await Promise.all([
    prisma.booking.findMany({
      where: { parentId: user.id },
      orderBy: { dateTime: "desc" },
      include: { sitter: { select: { name: true } } },
    }),
    getParentBookingEligibility(user.id),
    prisma.bookingRequest.findMany({
      where: { parentId: user.id, status: "OPEN" },
      orderBy: { startTime: "asc" },
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { newsletterOptIn: true, newsletterOptOutAt: true },
    }),
  ]);
  // Someone who deliberately unsubscribed isn't asked again here.
  const showNewsletterPrompt =
    account && !account.newsletterOptIn && !account.newsletterOptOutAt;
  const active = bookings.filter((b) =>
    ["REQUESTED", "APPROVED", "IN_PROGRESS"].includes(b.status),
  );
  const past = bookings.filter((b) =>
    ["COMPLETED", "DECLINED", "CANCELLED"].includes(b.status),
  );

  return (
    <div className="space-y-6">
      <PageTitle
        title={`Hi, ${user.name}`}
        subtitle="Book a vetted Ri'aya sitter around your schedule."
      />

      <div className="rounded-xl bg-brand-teal p-5 text-white shadow-sm">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-brand-coral" />
          <h2 className="text-sm font-semibold uppercase tracking-wide">
            Your peace of mind
          </h2>
        </div>
        <ul className="mt-3 grid gap-2 text-sm text-brand-blue-light sm:grid-cols-2">
          {[
            "Every sitter is manually vetted & hand-listed by our team.",
            "A liability waiver + itemised pricing on every booking.",
            "Secure in-app messaging — no numbers exchanged.",
            "We never store your child's full name or photo.",
          ].map((line) => (
            <li key={line} className="flex gap-2">
              <span aria-hidden className="font-bold text-white">
                ✓
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      {!eligibility.canBook && (
        <div className="rounded-xl border border-brand-coral/40 bg-brand-coral/10 p-5">
          <h2 className="font-semibold text-brand-ink">
            Finish verifying to book
          </h2>
          <p className="mt-1 text-sm text-brand-teal">
            Your account is at{" "}
            <strong>{LEVEL_LABEL[eligibility.level]}</strong>. Reach{" "}
            <strong>{LEVEL_LABEL[eligibility.required]}</strong> to start
            booking vetted sitters.
          </p>
          <div className="mt-3">
            <ButtonLink href="/parent/verify">Verify my account</ButtonLink>
          </div>
        </div>
      )}

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/illustrations/spot-outdoors.webp"
            alt="A hijabi babysitter walking with two children"
            className="hidden h-20 w-20 rounded-lg object-cover sm:block"
          />
          <div>
            <h2 className="font-semibold text-brand-ink">Find & book a sitter</h2>
            <p className="text-sm text-brand-teal-light">
              See real availability from our currently-listed, vetted sitters.
            </p>
          </div>
        </div>
        <ButtonLink
          href={eligibility.canBook ? "/parent/schedule" : "/parent/verify"}
        >
          {eligibility.canBook ? "View availability" : "Verify to book"}
        </ButtonLink>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold text-brand-ink">Sitter profiles</h2>
          <p className="text-sm text-brand-teal-light">
            Get to know our sitters: photo, bio, rate, checks and parent
            reviews.
          </p>
        </div>
        <ButtonLink href="/parent/sitters" variant="secondary">
          View sitter profiles
        </ButtonLink>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold text-brand-ink">
            Need a time nobody has posted?
          </h2>
          <p className="text-sm text-brand-teal-light">
            Post the date and time you need — our team and every listed sitter
            see it, and the first one free picks it up.
          </p>
        </div>
        <ButtonLink
          href={eligibility.canBook ? "/parent/requests/new" : "/parent/verify"}
          variant="secondary"
        >
          {eligibility.canBook ? "Request a sitter" : "Verify to request"}
        </ButtonLink>
      </Card>

      {showNewsletterPrompt && (
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-brand-ink">
              Ri&apos;aya news and availability updates
            </h2>
            <p className="text-sm text-brand-teal-light">
              {NEWSLETTER_CONSENT_TEXT}
            </p>
          </div>
          <ActionButton action={optInToNewsletter} variant="secondary">
            Sign me up
          </ActionButton>
        </Card>
      )}

      {openRequests.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Waiting for a sitter</h2>
          <div className="space-y-3">
            {openRequests.map((r) => (
              <Card key={r.id}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {dt(r.startTime)} · {r.durationHours}h
                    </p>
                    <p className="text-sm text-slate-600">
                      {r.numberOfChildren} child(ren), ages {r.childrenAgeRange}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {requestRef(r.requestNumber)} · sitters have been notified
                      — we&apos;ll email you as soon as one picks it up.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge color="amber">OPEN REQUEST</Badge>
                    <ButtonLink
                      href={`/parent/requests/${r.id}/edit`}
                      variant="secondary"
                    >
                      Change
                    </ButtonLink>
                    <ActionButton
                      action={cancelBookingRequest.bind(null, r.id)}
                      variant="secondary"
                      confirm="Withdraw this request?"
                    >
                      Withdraw
                    </ActionButton>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {bookings.length === 0 ? (
        <section>
          <h2 className="mb-3 font-semibold">Your bookings</h2>
          <EmptyState>
            No bookings yet.{" "}
            <Link href="/parent/schedule" className="text-brand-coral">
              Browse availability
            </Link>
            .
          </EmptyState>
        </section>
      ) : (
        <>
          <ParentBookingSection
            title="Active"
            bookings={active}
            empty="No active bookings."
          />
          <ParentBookingSection
            title="Past"
            bookings={past}
            empty="No past bookings."
          />
        </>
      )}
    </div>
  );
}

type ParentBooking = {
  id: string;
  dateTime: Date;
  durationHours: number;
  numberOfChildren: number;
  childrenAgeRange: string;
  isLastMinute: boolean;
  totalAmount: number;
  paidAt: Date | null;
  waiverAcceptedAt: Date | null;
  status: keyof typeof BOOKING_STATUS_COLOR;
  sitter: { name: string };
};

const STATUS_HINT: Record<string, string> = {
  REQUESTED: "Waiting for the sitter to approve",
  APPROVED: "Approved — pay to confirm",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  DECLINED: "Declined — slot reopened",
  CANCELLED: "Cancelled",
};

function ParentBookingSection({
  title,
  bookings,
  empty,
}: {
  title: string;
  bookings: ParentBooking[];
  empty: string;
}) {
  return (
    <section>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {bookings.length === 0 ? (
        <EmptyState>{empty}</EmptyState>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
            <Card key={b.id}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">
                    {dt(b.dateTime)} · {b.durationHours}h with {b.sitter.name}
                  </p>
                  <p className="text-sm text-slate-600">
                    {b.numberOfChildren} child(ren), ages {b.childrenAgeRange}
                    {b.isLastMinute && (
                      <span className="ml-2 text-amber-700">· last-minute</span>
                    )}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {`Total ${money(b.totalAmount)} · ${
                      b.paidAt && b.status === "APPROVED"
                        ? `Paid ${dt(b.paidAt)} — confirmed`
                        : STATUS_HINT[b.status]
                    }`}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div className="flex items-center gap-2">
                    <Badge color={bookingStage(b).color}>
                      {bookingStage(b).label}
                    </Badge>
                  </div>
                  <Link
                    href={`/bookings/${b.id}`}
                    className="text-sm font-medium text-brand-coral"
                  >
                    View
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
