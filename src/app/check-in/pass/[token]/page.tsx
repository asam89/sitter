import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge, ButtonLink, Card, PageTitle, buttonClass } from "@/components/ui";
import { familyPasses, passQrSvg } from "@/lib/care";
import { time } from "@/lib/format";
import { INSTAGRAM_URL } from "@/lib/social";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your QR passes",
  robots: { index: false, follow: false },
  // The address is the key to this page; don't hand it to sites we link to.
  referrer: "no-referrer",
};

export default async function PassPage({
  params,
}: {
  params: { token: string };
}) {
  const family = await familyPasses(params.token);
  if (!family) notFound();
  if (family.expired) {
    return (
      <Card className="mx-auto max-w-md space-y-3 text-center">
        <h1 className="text-xl font-bold">These passes have expired</h1>
        <p>Please fill in the form again so we have current details.</p>
        <ButtonLink href="/check-in">Fill in the form</ButtonLink>
      </Card>
    );
  }
  const passes = await Promise.all(
    family.children.map(async (c) => ({ ...c, qr: await passQrSvg(c.token) })),
  );
  return (
    <div className="mx-auto max-w-md space-y-4">
      <PageTitle
        title={passes.length > 1 ? "Your QR passes" : "Your QR pass"}
        subtitle="Show this to our staff at drop-off and again at pick-up. Take a screenshot so you have it."
      />
      {passes.map((c) => (
        <Card key={c.token} className="space-y-2 text-center">
          <h2 className="text-2xl font-bold">{c.name}</h2>
          <div
            role="img"
            aria-label={`QR pass for ${c.name}`}
            className="mx-auto w-full max-w-xs"
            dangerouslySetInnerHTML={{ __html: c.qr }}
          />
          {c.activeSince ? (
            <Badge color="green">In our care since {time(c.activeSince)}</Badge>
          ) : (
            <Badge>Not checked in</Badge>
          )}
        </Card>
      ))}
      <p className="text-sm text-brand-teal-light">
        Use the same pass next time. It stops working if you don&apos;t visit
        for 60 days.
      </p>
      <Card className="space-y-3 text-center">
        <p className="font-medium">Need a trusted sitter at home too?</p>
        <div className="flex flex-col gap-2">
          <ButtonLink href="/signup">Create a free parent account</ButtonLink>
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("secondary")}
          >
            Follow us on Instagram
          </a>
        </div>
      </Card>
    </div>
  );
}
