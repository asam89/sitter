import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { getSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Child pass",
  robots: { index: false, follow: false },
};

// Where a child's QR code points. Staff go to the child's page; anyone else
// learns nothing, not even whether the code is real.
export default async function CarePassPage({
  params,
}: {
  params: { token: string };
}) {
  const session = await getSession();
  if (session?.user?.role === "ADMIN") {
    redirect(`/admin/care/${encodeURIComponent(params.token)}`);
  }
  return (
    <Card className="mx-auto max-w-md space-y-2 text-center">
      <h1 className="text-xl font-bold">Ri&apos;aya child pass</h1>
      <p>Show this QR code to our staff at drop-off and pick-up.</p>
      <p className="text-sm text-brand-teal-light">
        Staff: log in on this device, then scan again.
      </p>
    </Card>
  );
}
