import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getBusinessSettings } from "@/lib/settings";
import { changeBookingRequest } from "@/lib/booking-change-actions";
import { PageTitle } from "@/components/ui";
import { requestRef } from "@/lib/format";
import { EditRequestForm } from "./EditRequestForm";

export const dynamic = "force-dynamic";

// datetime-local wants a local "YYYY-MM-DDTHH:mm"; the app runs in
// America/Toronto so the server's local time is the family's.
function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

export default async function EditRequestPage({
  params,
}: {
  params: { id: string };
}) {
  const user = await requireUser();
  const request = await prisma.bookingRequest.findUnique({
    where: { id: params.id },
  });
  if (!request) notFound();
  if (request.parentId !== user.id && user.role !== "ADMIN") redirect("/");
  // Once a sitter claims it, the request is a booking and changes happen there.
  if (request.status === "CLAIMED" && request.bookingId) {
    redirect(`/bookings/${request.bookingId}`);
  }
  if (request.status !== "OPEN") redirect("/parent");

  const settings = await getBusinessSettings();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageTitle
        title={`Change request ${requestRef(request.requestNumber)}`}
        subtitle="You can change your request until a sitter picks it up."
      />
      <EditRequestForm
        action={changeBookingRequest}
        requestId={request.id}
        startTime={localInputValue(request.startTime)}
        minStartTime={localInputValue(new Date())}
        durationHours={request.durationHours}
        minHours={settings.minBookingHours}
        numberOfChildren={request.numberOfChildren}
        childrenAgeRange={request.childrenAgeRange}
        notes={request.notes ?? ""}
      />
    </div>
  );
}
