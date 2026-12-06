import Link from "next/link";
import type { EmailDeliveryStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { Badge, Card, EmptyState, PageTitle } from "@/components/ui";
import { ActionButton } from "@/components/ActionButton";
import { dt } from "@/lib/format";
import { EMAIL_DELIVERY_LIMITS } from "@/lib/email-outbox";
import { adminDismissEmail, adminResendEmail } from "@/lib/email-actions";

export const dynamic = "force-dynamic";

const LABEL: Record<EmailDeliveryStatus, string> = {
  SENT: "Sent",
  RETRYING: "Will retry",
  FAILED: "Not delivered",
};
const COLOR: Record<EmailDeliveryStatus, "green" | "amber" | "red"> = {
  SENT: "green",
  RETRYING: "amber",
  FAILED: "red",
};

const FILTERS: { key: string; label: string; where: Prisma.EmailDeliveryWhereInput }[] = [
  // Failed time-sensitive emails (reset links, codes) are never stored, so
  // there's nothing to do about them here: they show under All only.
  {
    key: "problems",
    label: "Needs attention",
    where: {
      OR: [{ status: "RETRYING" }, { status: "FAILED", body: { not: null } }],
    },
  },
  { key: "all", label: "All", where: {} },
  { key: "sent", label: "Sent", where: { status: "SENT" } },
];

// Every email Ri'aya has sent through Resend, and what happened to it.
export default async function AdminEmailsPage({
  searchParams,
}: {
  searchParams: { show?: string };
}) {
  await requireRole("ADMIN");
  const filter = FILTERS.find((f) => f.key === searchParams.show) ?? FILTERS[0];
  const since7d = new Date(Date.now() - 7 * 24 * 3_600_000);

  const [rows, sent7d, retrying, failedOpen] = await Promise.all([
    prisma.emailDelivery.findMany({
      where: filter.where,
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.emailDelivery.count({
      where: { status: "SENT", createdAt: { gte: since7d } },
    }),
    prisma.emailDelivery.count({ where: { status: "RETRYING" } }),
    prisma.emailDelivery.count({
      where: { status: "FAILED", body: { not: null } },
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageTitle
        title="Emails"
        subtitle={`Every email Ri'aya sends is recorded here. One that can't go out is re-sent automatically for about a day (${EMAIL_DELIVERY_LIMITS.maxAttempts} tries); if it still fails, Admins are alerted and it waits here to be sent again. Records are kept ${EMAIL_DELIVERY_LIMITS.logDays} days.`}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-2xl font-bold">{sent7d}</p>
          <p className="text-sm text-slate-500">Sent in the last 7 days</p>
        </Card>
        <Card>
          <p className="text-2xl font-bold">{retrying}</p>
          <p className="text-sm text-slate-500">Waiting to be re-sent</p>
        </Card>
        <Card>
          <p
            className={`text-2xl font-bold ${failedOpen > 0 ? "text-red-700" : ""}`}
          >
            {failedOpen}
          </p>
          <p className="text-sm text-slate-500">
            Not delivered, can be sent again
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/admin/emails?show=${f.key}`}
            className={
              f.key === filter.key
                ? "rounded-full bg-brand-teal px-3 py-1 text-white"
                : "rounded-full bg-slate-100 px-3 py-1 text-slate-700"
            }
          >
            {f.label}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState>
          {filter.key === "problems"
            ? "Nothing waiting: every email has gone through."
            : "No emails recorded yet."}
        </EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">To</th>
                <th className="py-2 pr-3">Subject</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="whitespace-nowrap py-2 pr-3">
                    {dt(r.createdAt)}
                  </td>
                  <td className="py-2 pr-3">{r.toAddress}</td>
                  <td className="py-2 pr-3">
                    {r.subject}
                    {r.status !== "SENT" && r.lastError && (
                      <div className="mt-1 text-xs text-red-700">
                        {r.lastError}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3">
                    <Badge color={COLOR[r.status]}>{LABEL[r.status]}</Badge>
                    <div className="mt-1 text-xs text-slate-500">
                      {r.status === "SENT" && r.sentAt
                        ? r.attempts > 1
                          ? `On try ${r.attempts}, ${dt(r.sentAt)}`
                          : null
                        : r.status === "RETRYING" && r.nextAttemptAt
                          ? `Try ${r.attempts + 1} after ${dt(r.nextAttemptAt)}`
                          : `${r.attempts} ${r.attempts === 1 ? "try" : "tries"}`}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {r.status === "FAILED" && !r.body && (
                      <span className="text-xs text-slate-500">
                        Not kept (time-sensitive or dismissed)
                      </span>
                    )}
                    {r.status !== "SENT" && r.body && (
                      <div className="flex flex-wrap gap-2">
                        <ActionButton action={adminResendEmail.bind(null, r.id)}>
                          Send again
                        </ActionButton>
                        {r.status === "FAILED" && (
                          <ActionButton
                            variant="secondary"
                            action={adminDismissEmail.bind(null, r.id)}
                            confirm="Dismiss this email? It won't be sent, and it stops counting as needing attention."
                          >
                            Dismiss
                          </ActionButton>
                        )}
                      </div>
                    )}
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
