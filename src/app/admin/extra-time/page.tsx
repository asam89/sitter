import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { Badge, Card, EmptyState, PageTitle } from "@/components/ui";
import { bookingRef, dt, money, time } from "@/lib/format";
import {
  EXTRA_TIME_STATUS_COLOR,
  EXTRA_TIME_STATUS_LABEL,
  durationLabel,
  extraTimeRuleText,
} from "@/lib/extra-time";

export const dynamic = "force-dynamic";

// Every extra-time report, newest first. Actions (record payment, cancel,
// mark the sitter paid) live on each booking's page, next to the context.
export default async function AdminExtraTimePage() {
  await requireRole("ADMIN");
  const requests = await prisma.extraTimeRequest.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      booking: {
        select: {
          id: true,
          bookingNumber: true,
          dateTime: true,
          parent: { select: { name: true } },
          sitter: { select: { name: true } },
        },
      },
    },
  });
  const sitterOwed = requests
    .filter((r) => r.status === "PAID" && !r.sitterPaidAt)
    .reduce((sum, r) => sum + r.sitterAmount, 0);
  const familyOwed = requests
    .filter((r) => r.status === "PENDING" || r.status === "DISPUTED")
    .reduce((sum, r) => sum + r.totalAmount, 0);

  return (
    <div className="space-y-6">
      <PageTitle
        title="Extra time"
        subtitle={`Sitters report when a session ran over. ${extraTimeRuleText()}`}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-2xl font-bold">{money(familyOwed)}</p>
          <p className="text-sm text-slate-500">
            Waiting on families (including queried)
          </p>
        </Card>
        <Card>
          <p className="text-2xl font-bold">{money(sitterOwed)}</p>
          <p className="text-sm text-slate-500">
            Paid by families, not yet sent to sitters
          </p>
        </Card>
      </div>
      {requests.length === 0 ? (
        <EmptyState>No extra time has been reported yet.</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Booking</th>
                <th className="py-2 pr-3">Family / sitter</th>
                <th className="py-2 pr-3">Finished</th>
                <th className="py-2 pr-3">Family pays</th>
                <th className="py-2 pr-3">Sitter</th>
                <th className="py-2 pr-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3">
                    <Link
                      href={`/bookings/${r.booking.id}`}
                      className="font-medium text-brand-teal underline"
                    >
                      {bookingRef(r.booking.bookingNumber)}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {dt(r.booking.dateTime)}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {r.booking.parent.name}
                    <div className="text-xs text-slate-500">
                      {r.booking.sitter.name}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {time(r.actualEndTime)}
                    <div className="text-xs text-slate-500">
                      {durationLabel(r.billedMinutes)} billed
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {money(r.totalAmount)}
                    <div className="text-xs text-slate-500">
                      Ri&apos;aya {money(r.platformFeeAmount)}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {money(r.sitterAmount)}
                    <div className="text-xs text-slate-500">
                      {r.sitterPaidAt
                        ? `Sent ${dt(r.sitterPaidAt)}`
                        : r.status === "PAID"
                          ? "Not sent yet"
                          : "—"}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    <Badge color={EXTRA_TIME_STATUS_COLOR[r.status]}>
                      {EXTRA_TIME_STATUS_LABEL[r.status]}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
