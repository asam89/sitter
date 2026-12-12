import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { setMyRate } from "@/lib/actions";
import {
  effectiveRate,
  extraChildFeeLabel,
  familyHourlyRate,
  sitterPayout,
} from "@/lib/pricing";
import { getBusinessSettings } from "@/lib/settings";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageTitle,
  buttonClass,
} from "@/components/ui";
import { sittersWithCurrentVsc } from "@/lib/screening";
import {
  APPLICATION_STATUS_COLOR,
  BOOKING_STATUS_COLOR,
  bookingStage,
} from "@/lib/status";
import { PublicProfileCard } from "./PublicProfileCard";
import { SearchListingForm } from "@/components/SearchListingForm";
import { updateMySearchListing } from "@/lib/sitter-profile-actions";
import { pickAbout } from "@/lib/sitter-about";
import { dt, money, moneyHr } from "@/lib/format";
import { unreadTeamMessageCount } from "@/lib/team-messages";
import { openShiftCoverCount } from "@/lib/shift-covers";

export const dynamic = "force-dynamic";

export default async function SitterDashboard({
  searchParams,
}: {
  searchParams: { rate?: string };
}) {
  const user = await requireRole("SITTER");
  const rateSaved = searchParams.rate === "saved";
  const [application, profile, settings] = await Promise.all([
    prisma.sitterApplication.findUnique({ where: { userId: user.id } }),
    prisma.sitterProfile.findUnique({
      where: { userId: user.id },
      include: { slots: { where: { status: "OPEN" } } },
    }),
    getBusinessSettings(),
  ]);
  // Requests from families for times nobody has posted availability for; any
  // listed sitter can pick these up.
  const openRequestCount = profile?.isListed
    ? await prisma.bookingRequest.count({
        where: { status: "OPEN", startTime: { gt: new Date() } },
      })
    : 0;
  const bookings = await prisma.booking.findMany({
    where: { sitterId: user.id },
    orderBy: { dateTime: "desc" },
    include: { parent: { select: { name: true } } },
  });
  const hasCurrentVsc = (await sittersWithCurrentVsc([user.id])).has(user.id);
  const unreadMessages = await unreadTeamMessageCount(user.id);
  const coverCount = profile ? await openShiftCoverCount(user.id) : 0;
  const pending = bookings.filter((b) => b.status === "REQUESTED");
  const upcoming = bookings.filter((b) =>
    ["APPROVED", "IN_PROGRESS"].includes(b.status),
  );
  const history = bookings.filter((b) =>
    ["COMPLETED", "DECLINED", "CANCELLED"].includes(b.status),
  );

  return (
    <div className="space-y-6">
      <PageTitle title={`Hi, ${user.name}`} subtitle="Your sitter dashboard." />

      <Card className={unreadMessages > 0 ? "border-brand-coral/40" : ""}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Messages from the team</h2>
            <p className="mt-1 text-sm text-slate-600">
              {unreadMessages > 0
                ? `You have ${unreadMessages} unread message${unreadMessages === 1 ? "" : "s"}.`
                : "Announcements and notes from Ri'aya land here."}
            </p>
          </div>
          <ButtonLink
            href="/sitter/inbox"
            variant={unreadMessages > 0 ? "primary" : "secondary"}
          >
            {unreadMessages > 0 ? `Read (${unreadMessages})` : "Open inbox"}
          </ButtonLink>
        </div>
      </Card>

      {coverCount > 0 && (
        <Card className="border-brand-coral/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Shifts needing cover</h2>
              <p className="mt-1 text-sm text-slate-600">
                {coverCount} booked shift{coverCount === 1 ? "" : "s"} need
                {coverCount === 1 ? "s" : ""} a sitter. First to take one gets
                it.
              </p>
            </div>
            <ButtonLink href="/sitter/shifts">View shifts</ButtonLink>
          </div>
        </Card>
      )}

      {/* Vetting / listing status */}
      {/* A sitter created by an Admin is already vetted and has a profile but
          never filled in an application, so the profile wins over its absence. */}
      {!profile ? (
        !application ? (
          <Card>
            <h2 className="font-semibold">Get vetted to start sitting</h2>
            <p className="mt-1 text-sm text-slate-600">
              Every Ri&apos;aya sitter is manually vetted by our team before
              they can be listed and booked.
            </p>
            <div className="mt-3">
              <ButtonLink href="/sitter/apply">Start application</ButtonLink>
            </div>
          </Card>
        ) : (
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Application status</h2>
              <Badge color={APPLICATION_STATUS_COLOR[application.status]}>
                {application.status.replace("_", " ")}
              </Badge>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Your requested rate: {moneyHr(application.targetPayRate)}.
            </p>
            {application.status === "REJECTED" ? (
              <>
                {application.adminNotes && (
                  <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                    {application.adminNotes}
                  </p>
                )}
                <div className="mt-3">
                  <ButtonLink href="/sitter/apply" variant="secondary">
                    Update &amp; re-apply
                  </ButtonLink>
                </div>
              </>
            ) : application.status === "INTERVIEW" ? (
              <p className="mt-2 rounded-lg bg-brand-cream px-3 py-2 text-sm text-brand-teal">
                Our team would like to interview you
                {application.interviewScheduledAt
                  ? ` on ${dt(application.interviewScheduledAt)}.`
                  : ". We\u2019ll reach out to arrange a time."}{" "}
                This is the final step before we vet and list you.
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                We&apos;ll email you once our team has reviewed your
                application. Vetting includes a short interview with our
                reviewers.
              </p>
            )}
          </Card>
        )
      ) : (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">You&apos;re vetted</h2>
              <p className="mt-1 text-sm text-slate-600">
                Your rate is {moneyHr(effectiveRate(profile))}
                {profile.baseRate === null
                  ? " (Ri'aya's starting rate until you set your own)"
                  : ""}
                {application
                  ? `. Your application proposed ${moneyHr(application.targetPayRate)}.`
                  : "."}
              </p>
              {/* A sitter who never saved a rate is booked at the starting
                  rate Ri'aya set when listing her, which may not be what she
                  asked for. Ask her to check it until she saves one. */}
              {profile.baseRate === null && !rateSaved && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  Please check your rate. You&apos;re being booked at
                  Ri&apos;aya&apos;s starting rate of{" "}
                  {moneyHr(effectiveRate(profile))} until you save your own.
                  Enter the hourly rate you want and press Save rate.
                </p>
              )}
              {rateSaved && (
                <p
                  role="status"
                  className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
                >
                  Saved. New bookings use {moneyHr(effectiveRate(profile))};
                  bookings already made keep their agreed price.
                </p>
              )}
              {/* Sitters price their own time; confirmed bookings keep the
                  rate they were quoted at. */}
              <form action={setMyRate} className="mt-3 flex items-end gap-2">
                <label className="text-sm font-medium">
                  Your hourly rate (CAD)
                  <input
                    type="number"
                    name="baseRate"
                    min={1}
                    max={500}
                    required
                    defaultValue={effectiveRate(profile)}
                    className="mt-1 w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <button type="submit" className={buttonClass("secondary")}>
                  Save rate
                </button>
              </form>
              <p className="mt-1 text-xs text-slate-500">
                You keep your full rate. Families see{" "}
                {moneyHr(familyHourlyRate(effectiveRate(profile), settings))},
                which includes Ri&apos;aya&apos;s fee. Enter your rate for one
                child:{" "}
                {settings.extraChildFeeAmount > 0
                  ? `extra children add ${extraChildFeeLabel(settings)}, `
                  : ""}
                and short-notice fees are added on top. Those all go to you.
                Existing bookings keep their agreed price.
              </p>
            </div>
            <Badge color={profile.isListed ? "green" : "amber"}>
              {profile.isListed ? "Listed — bookable" : "Not currently listed"}
            </Badge>
          </div>
          {!profile.isListed && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Only Ri&apos;aya can list you. You can still set your availability
              now so you&apos;re ready when we list you.
            </p>
          )}
          {!hasCurrentVsc && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              We don&apos;t have a current police vulnerable sector check on
              file for you.{" "}
              <Link href="/sitter/screening" className="font-medium underline">
                Upload it securely
              </Link>{" "}
              — it&apos;s encrypted, and families never see the document.
            </p>
          )}
          <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Ri&apos;aya pays you by Interac e-Transfer after each completed
            booking, to the email on this account ({user.email}).
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <ButtonLink href="/sitter/availability">
              Manage availability ({profile.slots.length} open)
            </ButtonLink>
            <ButtonLink href="/sitter/screening" variant="secondary">
              Checks &amp; certifications
            </ButtonLink>
            {profile.isListed && (
              <ButtonLink href="/sitter/requests" variant="secondary">
                Open requests ({openRequestCount})
              </ButtonLink>
            )}
          </div>
        </Card>
      )}

      {profile && (
        <Card>
          <h2 className="font-semibold">Where families find you</h2>
          <p className="mt-1 text-sm text-slate-600">
            Families can search for a sitter before they make an account. They
            see your first name and last initial, your area, your rate and your
            open times. Never your surname, address, phone or email.
          </p>
          {profile.listingPaused ? (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Your listing is paused, so families can&apos;t find or book you.
              Untick &quot;Pause my listing&quot; when you&apos;re back.
            </p>
          ) : (
            !profile.homeFsa && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Add the start of your postal code so families near you see you
                first.
              </p>
            )
          )}
          <SearchListingForm
            listing={profile}
            action={updateMySearchListing}
          />
        </Card>
      )}

      {/* Public profile: photo + bio + opt-in (only once vetted) */}
      {profile && (
        <PublicProfileCard
          profileId={profile.id}
          bio={profile.bio ?? ""}
          about={pickAbout(profile)}
          publicOptIn={profile.publicOptIn}
          hasPhoto={Boolean(profile.photoPath)}
          showcased={profile.showcased}
        />
      )}

      {/* Bookings — grouped by lifecycle stage */}
      <BookingSection
        title="Pending your approval"
        bookings={pending}
        empty="No requests waiting on you."
        highlight
      />
      <BookingSection
        title="Upcoming"
        bookings={upcoming}
        empty="No approved bookings yet."
      />
      <BookingSection
        title="History"
        bookings={history}
        empty="No past bookings."
      />
    </div>
  );
}

type SitterBooking = {
  id: string;
  dateTime: Date;
  durationHours: number;
  numberOfChildren: number;
  childrenAgeRange: string;
  isLastMinute: boolean;
  baseAmount: number;
  rushFeeAmount: number;
  platformFeeAmount: number;
  totalAmount: number;
  paidAt: Date | null;
  waiverAcceptedAt: Date | null;
  status: keyof typeof BOOKING_STATUS_COLOR;
  parent: { name: string };
};

function BookingSection({
  title,
  bookings,
  empty,
  highlight,
}: {
  title: string;
  bookings: SitterBooking[];
  empty: string;
  highlight?: boolean;
}) {
  return (
    <section>
      <h2 className="mb-3 font-semibold">
        {title}
        {highlight && bookings.length > 0 && (
          <span className="ml-2 rounded-full bg-brand-coral px-2 py-0.5 text-xs text-white">
            {bookings.length}
          </span>
        )}
      </h2>
      {bookings.length === 0 ? (
        <EmptyState>{empty}</EmptyState>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
            <Card key={b.id}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">
                    {dt(b.dateTime)} · {b.durationHours}h
                  </p>
                  <p className="text-sm text-slate-600">
                    {b.parent.name} · {b.numberOfChildren} child(ren), ages{" "}
                    {b.childrenAgeRange}
                    {b.isLastMinute && (
                      <span className="ml-2 text-amber-700">· last-minute</span>
                    )}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    You earn {money(sitterPayout(b))}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge color={bookingStage(b).color}>
                    {bookingStage(b).label}
                  </Badge>
                  <Link
                    href={`/bookings/${b.id}`}
                    className="text-sm font-medium text-brand-coral"
                  >
                    {b.status === "REQUESTED" ? "Review" : "View"}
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
