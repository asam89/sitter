import { Card, EmptyState, PageTitle } from "@/components/ui";
import { listCheckIns, type CheckInView } from "@/lib/event-check-in";
import { d, time } from "@/lib/format";
import { requireRole } from "@/lib/session";

export const dynamic = "force-dynamic";

const NONE = /^(none|no|n\/?a|nil|-)\.?$/i;

function Phone({ value }: { value: string }) {
  return (
    <a href={`tel:${value.replace(/[^\d+]/g, "")}`} className="underline">
      {value}
    </a>
  );
}

export default async function CheckInsPage() {
  const admin = await requireRole("ADMIN");
  const byDay = new Map<string, CheckInView[]>();
  for (const c of await listCheckIns(admin.id)) {
    const day = d(c.createdAt);
    byDay.set(day, [...(byDay.get(day) ?? []), c]);
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Event check-ins"
        subtitle="Families who filled in riaya.ca/check-in. Refresh for new arrivals."
      />
      {byDay.size === 0 && <EmptyState>No check-ins yet.</EmptyState>}
      {Array.from(byDay, ([day, list]) => (
        <section key={day} className="space-y-3">
          <h2 className="font-semibold">
            {day}: {list.reduce((n, c) => n + c.children.length, 0)} children,{" "}
            {list.length} {list.length === 1 ? "family" : "families"}
          </h2>
          {list.map((c) => (
            <Card key={c.id} className="space-y-2 text-sm">
              <ul className="space-y-1">
                {c.children.map((child, i) => {
                  const allergies = c.details?.allergies[i];
                  return (
                    <li key={i}>
                      <strong className="text-base">{child.name}</strong>, age {child.age}
                      {allergies &&
                        (NONE.test(allergies) ? (
                          <span className="text-slate-500"> · No allergies</span>
                        ) : (
                          <strong className="text-red-700"> · {allergies}</strong>
                        ))}
                    </li>
                  );
                })}
              </ul>
              <p>
                Parent: {c.parentName}
                {c.details && <>, <Phone value={c.details.parentPhone} /></>}
              </p>
              {c.details ? (
                <p>
                  Emergency: {c.details.emergencyName},{" "}
                  <Phone value={c.details.emergencyPhone} />
                </p>
              ) : (
                <p className="text-slate-500">Phone numbers and allergies deleted after 60 days.</p>
              )}
              <p className="text-slate-500">Waiver signed {time(c.createdAt)}</p>
            </Card>
          ))}
        </section>
      ))}
    </div>
  );
}
