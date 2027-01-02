import type { Metadata } from "next";
import Link from "next/link";
import {
  ButtonLink,
  Card,
  EmptyState,
  PageTitle,
  buttonClass,
} from "@/components/ui";
import { careBoard, recentVisits } from "@/lib/care";
import { auditCareView } from "@/lib/event-check-in";
import { d, dt, time } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { Allergies } from "./Allergies";
import { AutoRefresh } from "./AutoRefresh";
import { FindChild } from "./FindChild";
import { Scanner } from "./Scanner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kids in care" };

export default async function CarePage() {
  const admin = await requireRole("ADMIN");
  await auditCareView(admin.id);
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const [{ active, registered }, left] = await Promise.all([
    careBoard(),
    recentVisits({ checkedOutSince: midnight }),
  ]);
  const today = d(new Date());

  return (
    <div>
      <AutoRefresh seconds={15} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <PageTitle
          title="Kids in care"
          subtitle="Scan a pass at drop-off and again at pick-up."
        />
        <div className="mb-6 flex gap-2">
          <ButtonLink href="/check-in" variant="secondary">
            New family form
          </ButtonLink>
          <ButtonLink href="/admin/check-ins" variant="secondary">
            Signed waivers
          </ButtonLink>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-[18rem_1fr]">
        <div className="space-y-4">
          <Card>
            <Scanner />
          </Card>
          <Card>
            <FindChild
              kids={registered.map(({ token, name, age, parentName }) => ({
                token,
                name,
                age,
                parentName,
              }))}
            />
          </Card>
        </div>

        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-lg font-bold">
              Under active care: {active.length}
            </h2>
            {active.length === 0 && (
              <EmptyState>No children are checked in.</EmptyState>
            )}
            {active.map((c) => (
              <Card
                key={c.token}
                className="flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-lg">
                    <strong>{c.name}</strong>, age {c.age}
                  </p>
                  <p>
                    <Allergies value={c.allergies} />
                  </p>
                  <p className="text-sm">Parent: {c.parentName}</p>
                  {c.activeSince && (
                    <p
                      className={
                        d(c.activeSince) === today
                          ? "text-sm text-slate-500"
                          : "text-sm font-semibold text-red-700"
                      }
                    >
                      In since{" "}
                      {d(c.activeSince) === today
                        ? time(c.activeSince)
                        : dt(c.activeSince)}
                    </p>
                  )}
                </div>
                <Link
                  href={`/admin/care/${c.token}`}
                  className={`${buttonClass()} shrink-0 py-3`}
                >
                  Check out
                </Link>
              </Card>
            ))}
          </section>

          {left.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">
                Picked up today: {left.length}
              </h2>
              <ul className="divide-y divide-brand-teal/10 text-sm">
                {left.map((v) => (
                  <li key={v.id} className="py-2">
                    <Link href={`/admin/care/${v.childToken}`} className="font-medium">
                      {v.childName}
                    </Link>
                    , handed to {v.handedTo} at{" "}
                    {v.checkedOutAt && time(v.checkedOutAt)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
