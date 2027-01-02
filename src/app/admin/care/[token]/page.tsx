import type { Metadata } from "next";
import Link from "next/link";
import { Badge, ButtonLink, Card } from "@/components/ui";
import { careChild, passQrSvg, recentVisits } from "@/lib/care";
import { auditCareView } from "@/lib/event-check-in";
import { dt, time } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { Allergies } from "../Allergies";
import { CareControls } from "./CareControls";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Child" };

function Phone({ value }: { value: string }) {
  return (
    <a href={`tel:${value.replace(/[^\d+]/g, "")}`} className="underline">
      {value}
    </a>
  );
}

export default async function CareChildPage({
  params,
}: {
  params: { token: string };
}) {
  const admin = await requireRole("ADMIN");
  const child = await careChild(params.token);
  if (!child) {
    return (
      <Card className="mx-auto max-w-md space-y-3 text-center">
        <h1 className="text-xl font-bold">We don&apos;t recognise this pass</h1>
        <p>Find the child by name, or ask the parent to fill in the form.</p>
        <ButtonLink href="/admin/care">Back to kids in care</ButtonLink>
      </Card>
    );
  }
  await auditCareView(admin.id);
  const [visits, qr] = await Promise.all([
    recentVisits({ token: params.token }),
    passQrSvg(params.token),
  ]);
  const active = child.activeSince !== null;
  const expired = child.allergies === null;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link href="/admin/care" className="text-sm underline">
        Back to kids in care
      </Link>
      <Card className="space-y-4">
        <div>
          {child.activeSince ? (
            <Badge color="green">In care since {dt(child.activeSince)}</Badge>
          ) : (
            <Badge>Not checked in</Badge>
          )}
          <h1 className="mt-2 text-4xl font-bold">{child.name}</h1>
          <p className="text-lg">Age {child.age}</p>
        </div>
        <div>
          <p className="text-sm text-slate-500">Parent or guardian</p>
          <p className="text-2xl font-bold">{child.parentName}</p>
          {child.parentPhone && <Phone value={child.parentPhone} />}
          {child.parentEmail && <p>{child.parentEmail}</p>}
        </div>
        {!expired && (
          <>
            <div>
              <p className="text-sm text-slate-500">Allergies or medical needs</p>
              <p className="text-lg">
                <Allergies value={child.allergies} />
              </p>
            </div>
            <div>
              <p className="text-sm text-slate-500">Emergency contact</p>
              <p>
                {child.emergencyName},{" "}
                {child.emergencyPhone && <Phone value={child.emergencyPhone} />}
              </p>
            </div>
          </>
        )}
        {expired && !active ? (
          <p className="text-red-700">
            This pass has expired. Ask the parent to fill in riaya.ca/check-in
            again.
          </p>
        ) : (
          <CareControls
            token={child.token}
            name={child.name}
            parentName={child.parentName}
            active={active}
          />
        )}
      </Card>

      {!expired && (
        <details className="rounded-xl border border-brand-teal/10 bg-white p-5">
          <summary className="cursor-pointer font-medium">
            Show the QR pass
          </summary>
          <p className="mt-2 text-sm text-slate-500">
            If the parent lost theirs, they can take a photo of this.
          </p>
          <div
            role="img"
            aria-label={`QR pass for ${child.name}`}
            className="mx-auto max-w-xs"
            dangerouslySetInnerHTML={{ __html: qr }}
          />
        </details>
      )}

      {visits.length > 0 && (
        <Card>
          <h2 className="mb-2 font-semibold">Visits</h2>
          <ul className="space-y-2 text-sm">
            {visits.map((v) => (
              <li key={v.id}>
                In {dt(v.checkedInAt)}
                {v.checkedInBy && ` by ${v.checkedInBy}`}
                {v.checkedOutAt && (
                  <>
                    . Out {time(v.checkedOutAt)}
                    {v.checkedOutBy && ` by ${v.checkedOutBy}`}, handed to{" "}
                    {v.handedTo}
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
