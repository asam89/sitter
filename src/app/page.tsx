import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { NewsletterSignup } from "@/components/NewsletterSignup";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

// Ri'aya presents itself as a community connector: it brings families and
// trusted carers in the same community together, rather than selling care.
const PILLARS = [
  {
    title: "Neighbours you can trust",
    body: "Every sitter is interviewed by our team and holds a current vulnerable-sector check before they're listed. The trust comes from people who know the community.",
  },
  {
    title: "Families and carers, connected directly",
    body: "See real availability from sitters near you and book the hours you need. No browsing feeds, no back-and-forth to get started.",
  },
  {
    title: "One clear price",
    body: "Each sitter's hourly rate is shown all-in before you book. Only session add-ons, like short notice or extra children, are listed separately.",
  },
];

export default async function Home() {
  const session = await getSession();
  return (
    <div className="space-y-12">
      <section className="relative grid overflow-hidden rounded-2xl bg-brand-teal text-white md:grid-cols-2">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-25 md:w-1/2"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg,#8598B5 0 28px,transparent 28px 64px)",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute left-6 top-6 h-14 w-14 bg-brand-coral md:left-auto md:right-1/2 md:mr-6"
          style={{
            clipPath:
              "polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)",
          }}
        />
        <div className="relative px-8 py-14">
          <h1 className="max-w-md text-4xl font-bold leading-tight sm:text-5xl">
            Trusted care, from within your community.
          </h1>
          <p className="mt-4 max-w-md text-lg text-brand-blue-light">
            Ri&apos;aya is here to connect people in our communities: families
            who need a hand, and caring neighbours ready to give one. Every
            sitter is vetted by our team, and you book them directly.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {session?.user ? (
              <Link
                href={
                  session.user.role === "ADMIN"
                    ? "/admin"
                    : session.user.role === "SITTER"
                      ? "/sitter"
                      : "/parent"
                }
                className="rounded-lg bg-brand-coral px-5 py-2.5 font-semibold text-white hover:bg-brand-coral-dark"
              >
                Go to dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/signup?role=PARENT"
                  className="rounded-lg bg-brand-coral px-5 py-2.5 font-semibold text-white hover:bg-brand-coral-dark"
                >
                  Find a sitter
                </Link>
                <Link
                  href="/signup?role=SITTER"
                  className="rounded-lg border border-white/60 px-5 py-2.5 font-semibold text-white hover:bg-white/10"
                >
                  Apply to sit
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="relative flex items-end justify-center bg-brand-cream">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/illustrations/hero-babysitter.webp"
            alt="A hijabi babysitter reading a book to young children while another plays with blocks"
            className="h-full w-full object-cover"
          />
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-3">
        {PILLARS.map((p) => (
          <div
            key={p.title}
            className="rounded-xl border border-brand-teal/10 bg-white p-6 shadow-sm"
          >
            <h3 className="text-lg font-semibold text-brand-ink">{p.title}</h3>
            <p className="mt-2 text-sm text-brand-teal-light">{p.body}</p>
          </div>
        ))}
      </section>

      {/* Teaser for the next service. Sign-ups are tagged with their own
          source so Admin can see who's waiting for elder care. */}
      <section
        id="elder-care"
        className="relative overflow-hidden rounded-2xl border-2 border-brand-coral/40 bg-brand-cream p-6 sm:p-8"
      >
        <span className="inline-block rounded-full bg-brand-coral px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
          Coming soon
        </span>
        <h2 className="mt-3 text-2xl font-bold text-brand-ink sm:text-3xl">
          Ri&apos;aya Elder Care
        </h2>
        <p className="mt-2 max-w-2xl text-brand-teal">
          The same community-first care, for the elders in our lives.
          Companionship, a hand around the home, and check-in visits from
          vetted people in your own community. We&apos;re building it now.
        </p>
        <p className="mt-4 text-sm font-semibold text-brand-ink">
          Be the first to know when it opens.
        </p>
        <div className="mt-2 max-w-md">
          <NewsletterSignup source="elder-care-waitlist" />
        </div>
      </section>

      <section className="flex flex-col items-start justify-between gap-4 rounded-xl border border-brand-teal/10 bg-white p-6 md:flex-row md:items-center">
        <div>
          <h3 className="text-lg font-semibold text-brand-ink">
            The people behind the vetting
          </h3>
          <p className="mt-1 max-w-xl text-sm text-brand-teal-light">
            Every applicant is reviewed and interviewed by our team of ECEs,
            OCT-certified teachers, and trusted community members before they
            can be listed.
          </p>
        </div>
        <Link
          href="/team"
          className="shrink-0 rounded-lg border border-brand-teal/40 px-5 py-2.5 font-semibold text-brand-teal hover:bg-brand-teal hover:text-white"
        >
          Meet our team
        </Link>
      </section>

      <section className="rounded-xl border border-brand-teal/10 bg-white p-6">
        <h3 className="text-lg font-semibold text-brand-ink">
          Stay in the loop
        </h3>
        <p className="mt-1 max-w-xl text-sm text-brand-teal-light">
          Get sitter availability, new-sitter announcements and childcare tips.
          We&apos;ll send a confirmation link first.
        </p>
        <div className="mt-4 max-w-md">
          <NewsletterSignup source="home" />
        </div>
      </section>

      <section className="rounded-xl border border-brand-teal/10 bg-white p-6 text-sm text-brand-teal-light">
        Ri&apos;aya is a community platform that connects families with
        babysitters it has vetted. Sitters are independent contractors, not Ri&apos;aya employees,
        and vetting/listing is not a guarantee of conduct. We never collect a
        child&apos;s full legal name or photo.
      </section>
    </div>
  );
}
