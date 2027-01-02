import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { effectiveRate } from "@/lib/pricing";
import { requireRole } from "@/lib/session";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageTitle,
} from "@/components/ui";
import { REPORT_STATUS_COLOR, bookingStage } from "@/lib/status";
import { sittersWithCurrentVsc } from "@/lib/screening";
import { bookingRef, dt, money, moneyHr } from "@/lib/format";
import { HEALTHY_STATES, automationHealth } from "@/lib/automations";
import {
  ListingToggle,
  ReportControls,
  ShowcaseToggle,
  SuspendButton,
} from "./AdminControls";

export const dynamic = "force-dynamic";

// Total hours of a sitter's upcoming blocks in a given slot state.
function upcomingHours(
  slots: { startTime: Date; endTime: Date; status: string }[],
  status: "OPEN" | "BOOKED",
): number {
  return slots
    .filter((s) =>
      status === "OPEN" ? s.status === "OPEN" : s.status !== "OPEN",
    )
    .reduce(
      (sum, s) =>
        sum + (s.endTime.getTime() - s.startTime.getTime()) / 3_600_000,
      0,
    );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-sm text-slate-500">{label}</p>
    </Card>
  );
}

export default async function AdminDashboard() {
  await requireRole("ADMIN");

  const [
    pendingApps,
    sitters,
    listedCount,
    bookings,
    reports,
    revenueAgg,
    rushBookings,
    openRequests,
    pendingScreenings,
    extraTimeOpen,
    emailsFailed,
    inCare,
  ] = await Promise.all([
    prisma.sitterApplication.count({
      where: { status: { in: ["APPLIED", "UNDER_REVIEW", "INTERVIEW"] } },
    }),
    prisma.sitterProfile.findMany({
      include: {
        user: { select: { id: true, name: true, suspended: true } },
        // Upcoming blocks only, so the hours summary reflects what's bookable.
        slots: {
          where: { endTime: { gte: new Date() } },
          select: { startTime: true, endTime: true, status: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.sitterProfile.count({ where: { isListed: true } }),
    prisma.booking.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        parent: { select: { name: true } },
        sitter: { select: { name: true } },
      },
    }),
    prisma.report.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        reporter: { select: { name: true } },
        booking: {
          select: {
            id: true,
            parent: { select: { name: true } },
            sitter: { select: { name: true } },
          },
        },
      },
    }),
    prisma.booking.aggregate({
      // Revenue is recognised once a booking is paid (escrow) — regardless of
      // where it sits in the post-payment lifecycle.
      where: { paidAt: { not: null }, status: { not: "CANCELLED" } },
      _sum: { totalAmount: true, platformFeeAmount: true, rushFeeAmount: true },
    }),
    prisma.booking.count({
      where: {
        isLastMinute: true,
        paidAt: { not: null },
        status: { not: "CANCELLED" },
      },
    }),
    prisma.bookingRequest.count({
      where: { status: "OPEN", startTime: { gt: new Date() } },
    }),
    prisma.sitterScreening.count({ where: { status: "PENDING" } }),
    // Extra time the family hasn't settled, or a sitter's share not yet sent.
    prisma.extraTimeRequest.count({
      where: {
        OR: [
          { status: { in: ["PENDING", "DISPUTED"] } },
          { status: "PAID", sitterPaidAt: null },
        ],
      },
    }),
    // Emails that gave up after a day of retries and can still be sent again.
    prisma.emailDelivery.count({
      where: { status: "FAILED", body: { not: null } },
    }),
    prisma.careVisit.count({ where: { checkedOutAt: null } }),
  ]);

  // Which sitters Ri'aya can currently stand behind. A listed sitter without
  // one is the thing an Admin most needs to see from here.
  const vscOnFile = await sittersWithCurrentVsc(sitters.map((sp) => sp.userId));
  // Scheduled jobs that stopped or broke; otherwise they just go quiet.
  const brokenAutomations = (await automationHealth()).filter(
    (h) => !HEALTHY_STATES.includes(h.state) && h.state !== "NEVER_RUN",
  );

  const bookedRevenue = revenueAgg._sum.totalAmount ?? 0;
  const feeRevenue = revenueAgg._sum.platformFeeAmount ?? 0;
  const rushRevenue = revenueAgg._sum.rushFeeAmount ?? 0;
  const openReports = reports.filter((r) => r.status === "OPEN");

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <PageTitle title="Admin dashboard" subtitle="Ri'aya operations." />
        <div className="flex gap-2">
          <ButtonLink href="/admin/bookings" variant="secondary">
            Bookings
          </ButtonLink>
          <ButtonLink href="/admin/requests" variant="secondary">
            Requests ({openRequests})
          </ButtonLink>
          <ButtonLink href="/admin/applications" variant="secondary">
            Applications ({pendingApps})
          </ButtonLink>
          <ButtonLink href="/admin/parents" variant="secondary">
            Parents
          </ButtonLink>
          <ButtonLink href="/admin/users" variant="secondary">
            User accounts
          </ButtonLink>
          <ButtonLink href="/admin/broadcast" variant="secondary">
            Email parents
          </ButtonLink>
          <ButtonLink href="/admin/messages" variant="secondary">
            Message sitters
          </ButtonLink>
          <ButtonLink href="/admin/settings" variant="secondary">
            Business rules
          </ButtonLink>
          <ButtonLink href="/admin/terms" variant="secondary">
            Waiver &amp; terms
          </ButtonLink>
          <ButtonLink href="/admin/care" variant="secondary">
            Kids in care{inCare > 0 && ` (${inCare})`}
          </ButtonLink>
          <ButtonLink href="/admin/payouts" variant="secondary">
            Sitter payouts
          </ButtonLink>
          <ButtonLink href="/admin/invoices" variant="secondary">
            Invoices
          </ButtonLink>
          <ButtonLink href="/admin/extra-time" variant="secondary">
            Extra time{extraTimeOpen > 0 && ` (${extraTimeOpen} open)`}
          </ButtonLink>
          <ButtonLink href="/admin/roster" variant="secondary">
            Sitter profiles
            {pendingScreenings > 0 && ` (${pendingScreenings} to verify)`}
          </ButtonLink>
          <ButtonLink href="/admin/search-demand" variant="secondary">
            Search demand
          </ButtonLink>
          <ButtonLink href="/admin/emails" variant="secondary">
            Emails{emailsFailed > 0 && ` (${emailsFailed} not delivered)`}
          </ButtonLink>
          <ButtonLink href="/admin/errors" variant="secondary">
            Failures &amp; reports
          </ButtonLink>
          <ButtonLink href="/admin/automations" variant="secondary">
            Automations
            {brokenAutomations.length > 0 &&
              ` (${brokenAutomations.length} need attention)`}
          </ButtonLink>
        </div>
      </div>

      {brokenAutomations.length > 0 && (
        <Card>
          <p className="text-sm text-red-700">
            <strong>Scheduled jobs need attention:</strong>{" "}
            {brokenAutomations.map((h) => h.label).join(", ")}.{" "}
            <Link href="/admin/automations" className="underline">
              See automations
            </Link>
          </p>
        </Card>
      )}

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Metric label="Pending applications" value={String(pendingApps)} />
        <Metric
          label="Listed / vetted sitters"
          value={`${listedCount} / ${sitters.length}`}
        />
        <Metric label="Booked revenue (GMV)" value={money(bookedRevenue)} />
        <Metric
          label="Platform / rush revenue"
          value={`${money(feeRevenue)} / ${money(rushRevenue)}`}
        />
      </section>

      {/* Sitter listing control */}
      <section>
        <h2 className="mb-3 font-semibold">Vetted sitters — listing control</h2>
        {sitters.length === 0 ? (
          <EmptyState>No vetted sitters yet.</EmptyState>
        ) : (
          <div className="space-y-2">
            {sitters.map((sp) => (
              <Card key={sp.id}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      <Link
                        href={`/admin/roster/${sp.user.id}`}
                        className="hover:text-brand-coral"
                      >
                        {sp.user.name}
                      </Link>{" "}
                      <span className="text-sm text-slate-400">
                        {moneyHr(effectiveRate(sp))}
                      </span>
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <Badge color={sp.isListed ? "green" : "amber"}>
                        {sp.isListed ? "Listed" : "Unlisted"}
                      </Badge>
                      {sp.user.suspended && (
                        <Badge color="red">Suspended</Badge>
                      )}
                      {!vscOnFile.has(sp.user.id) && (
                        <Link href="/admin/screening">
                          <Badge color="red">No current VSC</Badge>
                        </Link>
                      )}
                      <span className="text-xs text-slate-500">
                        {upcomingHours(sp.slots, "OPEN")}h open ·{" "}
                        {upcomingHours(sp.slots, "BOOKED")}h booked
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/admin/sitters/${sp.id}`}
                      className="text-sm font-medium text-brand-coral"
                    >
                      Hours
                    </Link>
                    <ListingToggle
                      sitterProfileId={sp.id}
                      isListed={sp.isListed}
                    />
                    <ShowcaseToggle
                      sitterProfileId={sp.id}
                      showcased={sp.showcased}
                      optedIn={sp.publicOptIn}
                    />
                    <SuspendButton
                      userId={sp.user.id}
                      suspended={sp.user.suspended}
                    />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Reports */}
      <section>
        <h2 className="mb-3 font-semibold">
          Reports {openReports.length > 0 && `(${openReports.length} open)`}
        </h2>
        {reports.length === 0 ? (
          <EmptyState>No reports.</EmptyState>
        ) : (
          <div className="space-y-2">
            {reports.map((r) => (
              <Card key={r.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm">{r.reason}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      by {r.reporter.name} · booking {r.booking.parent.name} /{" "}
                      {r.booking.sitter.name} · {dt(r.createdAt)}
                    </p>
                    <Link
                      href={`/bookings/${r.booking.id}`}
                      className="text-xs font-medium text-brand-coral"
                    >
                      View booking
                    </Link>
                  </div>
                  <Badge color={REPORT_STATUS_COLOR[r.status]}>
                    {r.status}
                  </Badge>
                </div>
                {r.status !== "RESOLVED" && r.status !== "DISMISSED" && (
                  <div className="mt-2">
                    <ReportControls reportId={r.id} />
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Recent bookings */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Recent bookings</h2>
          <Link
            href="/admin/bookings"
            className="text-sm font-medium text-brand-coral"
          >
            Open bookings calendar
          </Link>
        </div>
        {bookings.length === 0 ? (
          <EmptyState>No bookings yet.</EmptyState>
        ) : (
          <div className="space-y-2">
            {bookings.map((b) => (
              <Card key={b.id}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">
                      <span className="font-mono text-xs text-slate-400">
                        {bookingRef(b.bookingNumber)}
                      </span>{" "}
                      {b.parent.name} → {b.sitter.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {dt(b.dateTime)} · {money(b.totalAmount)}
                      {b.isLastMinute && (
                        <span className="ml-1 text-amber-700">· rush</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge color={bookingStage(b).color}>
                      {bookingStage(b).label}
                    </Badge>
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
        <p className="mt-2 text-xs text-slate-400">
          {rushBookings} paid/completed booking(s) carried a rush fee.
        </p>
      </section>
    </div>
  );
}
