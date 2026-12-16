import type { Metadata } from "next";
import Link from "next/link";
import { getBusinessSettings } from "@/lib/settings";
import { getActiveTerms } from "@/lib/terms";
import { refundPolicyLines } from "@/lib/cancellation";
import { money } from "@/lib/format";
import { extraChildFeeLabel } from "@/lib/pricing";
import { latePickupPolicy } from "@/lib/late-pickup";
import { TermsDocument } from "@/components/TermsDocument";

export const metadata: Metadata = {
  title: "Booking policies & terms",
  alternates: { canonical: "/policies" },
  description:
    "How Ri'aya bookings work: minimum session length, pricing and fees, running late, cancellation and refund tiers, the liability waiver, and how to reach us.",
};

export const dynamic = "force-dynamic";

// Public, no login: every rule a family or sitter should be able to read before
// they sign up. The numbers come from BusinessSettings and the waiver from the
// live TermsVersion, so this page can never drift from what the booking flow
// actually charges and asks people to accept.

const SECTIONS = [
  ["how-it-works", "How a booking works"],
  ["pricing", "Pricing"],
  ["running-late", "Running late"],
  ["paying", "Paying"],
  ["cancellations", "Cancellations & refunds"],
  ["your-child", "Your child's information"],
  ["waiver", "Waiver & terms"],
  ["questions", "Questions"],
] as const;
type SectionId = (typeof SECTIONS)[number][0];

function Section({
  id,
  title,
  intro,
  children,
}: {
  id: SectionId;
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-2xl border border-brand-teal/10 bg-white p-6 shadow-sm sm:p-8"
    >
      <h2 className="text-xl font-semibold text-brand-ink">{title}</h2>
      {intro && <p className="mt-1 text-sm text-brand-teal-light">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5 text-[15px] leading-relaxed text-slate-700">
      {items.map((line) => (
        <li key={line} className="flex gap-3">
          <span
            aria-hidden="true"
            className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-coral"
          />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
}

function hourLabel(hour: number): string {
  const h = ((hour + 11) % 12) + 1;
  return `${h}${hour < 12 ? "am" : "pm"}`;
}

export default async function PoliciesPage() {
  const [s, terms] = await Promise.all([
    getBusinessSettings(),
    getActiveTerms(),
  ]);

  const pricing = [
    // Families are quoted all-in: the hourly rate shown already includes
    // what it costs to run Ri'aya, so it isn't broken out separately.
    `Every sitter's hourly rate is shown all-in before you book, and you pay for a minimum of ${s.minBookingHours} hour(s).`,
    `Bookings starting within ${s.lastMinuteThresholdHours}h carry a short-notice fee${s.rushFeeType === "PERCENT" ? ` of ${s.rushFeeAmount}% of the sitter's time` : ` of ${money(s.rushFeeAmount)}`}, which goes to the sitter.`,
  ];
  if (s.extraChildFeeAmount > 0) {
    pricing.push(
      `${extraChildFeeLabel(s)}, which goes to the sitter.`,
    );
  }
  if (s.lateNightFeeAmount > 0) {
    pricing.push(
      `${money(s.lateNightFeeAmount)} late-night fee if the session runs between ${hourLabel(s.lateNightStartHour)} and ${hourLabel(s.lateNightEndHour)}.`,
    );
  }
  if (s.overnightFeeAmount > 0) {
    pricing.push(
      `${money(s.overnightFeeAmount)} overnight fee if the session runs between ${hourLabel(s.overnightStartHour)} and ${hourLabel(s.overnightEndHour)}.`,
    );
  }
  pricing.push(
    "Each of these appears as its own line in the itemised total you see before paying — nothing is charged that you haven't seen.",
  );

  const late = latePickupPolicy();
  const published = terms.createdAt.toLocaleDateString("en-CA", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/Toronto",
  });
  const support = s.supportEmail ?? "info@riaya.ca";

  return (
    <div className="space-y-8">
      <header className="rounded-2xl bg-brand-teal px-6 py-10 text-white sm:px-10 sm:py-12">
        <h1 className="text-3xl font-bold sm:text-4xl">
          Booking policies &amp; terms
        </h1>
        <p className="mt-3 max-w-2xl text-brand-blue-light">
          The rules that apply to every Ri&apos;aya booking: pricing, running
          late, cancellations, and what families and sitters agree to. These
          are the same values the app charges and enforces.
        </p>
        <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-2">
          {SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-full bg-white/10 px-3 py-1 text-sm text-white ring-1 ring-white/20 transition hover:bg-white/20"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>

      <Section id="how-it-works" title="How a booking works">
        <ol className="space-y-3 text-[15px] leading-relaxed text-slate-700">
          {[
            "A parent creates an account and verifies their contact details. We don't place a sitter with an unverified family.",
            "You book an open time on a vetted sitter's calendar, or post a request for a time nobody has published yet.",
            "The sitter accepts or declines. A posted request becomes a confirmed booking as soon as a sitter picks it up.",
            "You pay to confirm. A booking isn't secured until payment is recorded.",
            "Reminders go to both sides before the session, and the sitter's payout is released once the booking is completed.",
          ].map((step, i) => (
            <li key={step} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-cream text-xs font-semibold text-brand-teal">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        id="pricing"
        title="Pricing"
        intro="Everything you'll pay is itemised before you confirm."
      >
        <Bullets items={pricing} />
      </Section>

      <Section
        id="running-late"
        title="Running late"
        intro="Life happens. Here's how we handle it, so your sitter and your children are looked after."
      >
        <div className="grid gap-6 sm:grid-cols-2">
          {late.map((part) => (
            <div key={part.heading}>
              <h3 className="mb-2 font-semibold text-brand-ink">
                {part.heading}
              </h3>
              <Bullets items={part.items} />
            </div>
          ))}
        </div>
      </Section>

      <Section id="paying" title="Paying">
        <Bullets
          items={[
            "Credit card, charged in the app when you confirm.",
            s.etransferEmail
              ? `Interac e-Transfer to ${s.etransferEmail}. The booking stays unconfirmed until we've received and marked it paid.`
              : "Interac e-Transfer is offered on some bookings. The booking stays unconfirmed until we've received and marked it paid.",
          ]}
        />
      </Section>

      <Section id="cancellations" title="Cancellations & refunds">
        <Bullets items={refundPolicyLines(s)} />
      </Section>

      <Section id="your-child" title="Your child's information">
        <Bullets
          items={[
            "Allergy and medical notes you add to a booking are stored encrypted and released to the sitter only once the booking is confirmed.",
            "They're deleted after the session, and nobody else can read them.",
            "You can ask for a short intro call with your sitter before the session. It's optional, and declining it never affects your booking.",
          ]}
        />
      </Section>

      <Section
        id="waiver"
        title="Liability waiver & terms"
        intro="This is the text a parent accepts before each booking. Each acceptance is recorded against the version that was live at the time, so it never changes retroactively."
      >
        <div className="rounded-xl border border-brand-teal/10 bg-brand-cream/40 p-5 sm:p-7">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-brand-teal-light">
            <span className="rounded-full bg-white px-2.5 py-0.5 font-medium text-brand-teal ring-1 ring-brand-teal/15">
              Version {terms.version}
            </span>
            <span>Published {published}</span>
          </div>
          <TermsDocument body={terms.body} />
        </div>
      </Section>

      <Section id="questions" title="Questions">
        <p className="text-[15px] leading-relaxed text-slate-700">
          Email{" "}
          <a href={`mailto:${support}`} className="font-medium text-brand-teal underline">
            {support}
          </a>{" "}
          and we&apos;ll get back to you. Ready to start?{" "}
          <Link href="/signup" className="font-medium text-brand-teal underline">
            Create an account
          </Link>{" "}
          or{" "}
          <Link href="/sitter/apply" className="font-medium text-brand-teal underline">
            apply as a babysitter
          </Link>
          .
        </p>
      </Section>
    </div>
  );
}
