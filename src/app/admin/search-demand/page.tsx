import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { Card, EmptyState, PageTitle } from "@/components/ui";
import { dt } from "@/lib/format";

export const dynamic = "force-dynamic";

const DAYS = 90;

// What families look for on the public search page, and where nobody was free:
// the places and times to recruit for.
export default async function SearchDemandPage() {
  await requireRole("ADMIN");
  const searches = await prisma.searchLog.findMany({
    where: { createdAt: { gte: new Date(Date.now() - DAYS * 86_400_000) } },
    orderBy: { createdAt: "desc" },
    take: 5000,
  });
  const missed = searches.filter((s) => s.resultCount === 0);
  const areas = new Map<string, { total: number; missed: number }>();
  for (const s of searches) {
    const key = s.area ?? "No area given";
    const row = areas.get(key) ?? { total: 0, missed: 0 };
    row.total++;
    if (s.resultCount === 0) row.missed++;
    areas.set(key, row);
  }
  const byArea = Array.from(areas.entries()).sort(
    (a, b) => b[1].missed - a[1].missed || b[1].total - a[1].total,
  );
  const percent = searches.length
    ? Math.round((missed.length / searches.length) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <PageTitle
        title="Search demand"
        subtitle={`What families searched for in the last ${DAYS} days, and where no sitter was free. Use it to decide where to recruit. Nothing here identifies who searched.`}
      />
      {searches.length === 0 ? (
        <EmptyState>No searches yet.</EmptyState>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <p className="text-2xl font-bold">{searches.length}</p>
              <p className="text-sm text-slate-500">Searches</p>
            </Card>
            <Card>
              <p className="text-2xl font-bold">
                {missed.length} ({percent}%)
              </p>
              <p className="text-sm text-slate-500">Found nobody free</p>
            </Card>
          </div>
          <Card className="overflow-x-auto">
            <h2 className="mb-2 font-semibold">By area</h2>
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Area</th>
                  <th className="py-2 pr-3">Found nobody</th>
                  <th className="py-2 pr-3">All searches</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {byArea.map(([area, row]) => (
                  <tr key={area}>
                    <td className="py-2 pr-3">{area}</td>
                    <td className="py-2 pr-3">{row.missed}</td>
                    <td className="py-2 pr-3">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {missed.length > 0 && (
            <Card className="overflow-x-auto">
              <h2 className="mb-2 font-semibold">
                Latest searches that found nobody
              </h2>
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Searched</th>
                    <th className="py-2 pr-3">Area</th>
                    <th className="py-2 pr-3">Needed for</th>
                    <th className="py-2 pr-3">Children</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {missed.slice(0, 50).map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 pr-3">{dt(s.createdAt)}</td>
                      <td className="py-2 pr-3">{s.area ?? "—"}</td>
                      <td className="py-2 pr-3">
                        {s.startsAt
                          ? `${dt(s.startsAt)}, ${s.hours}h`
                          : "Any time"}
                      </td>
                      <td className="py-2 pr-3">{s.children}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
