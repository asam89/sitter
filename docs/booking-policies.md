# Booking policies: pricing, medical info, waiver, cancellation

Operational notes for the policy layer added on top of the booking lifecycle.
Every number below is Admin-editable at `/admin/settings`; nothing is baked
into code, and each booking snapshots the numbers in force when it was created
so later settings changes never alter an existing booking's price or refund.

## Pricing

Parent total = sitter's rate x hours + extras + Ri'aya's fee.

| Component | Source |
| --- | --- |
| Sitter's rate | Sitter sets it on their dashboard (`SitterProfile.baseRate`); the Admin-set `listedPayRate` is the fallback |
| Extra child | `extraChildFeeAmount` per child beyond the first; `extraChildFeeUnit` = `PER_HOUR` charges it for every hour of the session, `PER_BOOKING` once. Paid to the sitter. |
| Late night | `lateNightFeeAmount` when the session touches `lateNightStartHour`–`lateNightEndHour` (default 22:00–06:00) |
| Overnight | `overnightFeeAmount` when it touches `overnightStartHour`–`overnightEndHour` |
| Rush | `rushFee` when booked inside `lastMinuteThresholdHours` |
| Ri'aya's fee | `platformFee`, percent or flat, **added on top** so the sitter keeps their full rate |

Before approving, and on the booking page, sitters see what they earn as an
hourly figure for the booking's number of children (e.g. "$35/hr for 6h with
3 children"), so a mismatch with how they price their time shows up before
the session, not after.

Late-night and overnight can both apply to the same session. Minimum booking
length is `minBookingHours` (default 2), enforced on direct bookings, open
requests and the forms for both.

Sitter payout = total − Ri'aya's fee, so every surcharge flows to the sitter.

## Confirmation

Unchanged: sitter accepts → booking `APPROVED` → parent pays → `paidAt` set.
"Confirmed" means paid; an unpaid `APPROVED` booking is not confirmed.

## Per-child medical information

Optional at booking time: allergies, conditions, medications, special needs.
This is health data about minors, so:

- encrypted at rest with AES-256-GCM (`MEDICAL_ENCRYPTION_KEY`);
- readable only by the parent who entered it and the assigned sitter, and only
  once the booking is paid — never before assignment, never by Admin, never on
  a public page, in a URL, on the request board, or in any marketing tool;
- deleted 60 days after the session by `POST /api/maintenance/purge-medical`
  (run it daily; it needs `MAINTENANCE_TOKEN`);
- shown with a collection notice at the point of entry.

The retention window is a product decision (`MEDICAL_RETENTION_DAYS`), not a
legal opinion; confirm it against PHIPA/PIPEDA if that ever matters.

## Waiver and terms

Each booking stores the waiver version, acceptance timestamp, IP and
user-agent. The shipped waiver text (`v1`) has not been reviewed by a lawyer: a
blanket "no responsibility" clause in childcare is commonly unenforceable, so
counsel and liability insurance are still worth having. Replacing the text at
`/admin/terms` needs no deploy.

## Cancellation and refunds

Defaults, all editable:

| Who / when | Refund |
| --- | --- |
| Parent, `refundFullBeforeHours` (24h) or more before | 100% |
| Parent, between `lateCancelWindowHours` (2h) and 24h | `midRefundPercent` (100%) |
| Parent, less than 2h before | `lateRefundPercent` (50%) |
| Parent, at/after the start time or no-show | `afterStartRefundPercent` (0%) |
| Sitter or Ri'aya cancels | `sitterCancelRefundPercent` (100%), fee included |

Refunds include Ri'aya's fee. The policy is shown before payment, on the
booking page and again in the cancel form. Each cancellation records the tier,
percent, amount, who cancelled, their reason, and the processor's refund id and
status (`mock` when there was no real charge). With Stripe configured the
refund is issued against the original payment intent.

## Pre-session reminders

Both the parent and the sitter get a reminder before a **confirmed** (approved
and paid) booking starts — `reminderLeadHours` (24h) and
`reminderFinalLeadHours` (2h) ahead, either set to 0 to disable. Every reminder
email names the support address (`supportEmail`, default `info@riaya.ca`,
also shown in the site footer).

Driven by `POST /api/maintenance/booking-reminders` (needs `MAINTENANCE_TOKEN`).
Run it **hourly** — a reminder is never earlier than the cron interval allows.
Sends are idempotent: each booking's reminder timestamp is claimed before the
message goes out, and the final reminder also stamps the earlier one, so a job
that was down over the 24h mark won't later send a stale "tomorrow" reminder.

## Optional intro call

A parent can propose a short call before the session (default suggestion ~24h
ahead); the sitter accepts or declines. It is deliberately non-blocking — the
booking stands regardless of the interview status.

## Admin parent broadcast

`/admin/broadcast` has two audiences, and appends the sender identity
(`BUSINESS_IDENTITY`) plus a working unsubscribe link to both:

- **Newsletter subscribers** — express consent (`newsletterOptIn`).
- **All registered parents** — CASL's implied consent from an existing business
  relationship, which expires `IMPLIED_CONSENT_MONTHS` (24) after signup or the
  most recent booking. Intended for occasional service reminders, not ongoing
  marketing.

Anyone with `newsletterOptOutAt` set is excluded from both, and unsubscribing
works even for a parent who never ticked the box. Each send is logged with the
audience and its delivered, failed and suppressed counts. Transactional email
still reaches parents who have unsubscribed. This reflects our reading of CASL
and is not legal advice.

### Public sign-up form limits

The newsletter / elder-care waitlist form is public, and each sign-up sends a
confirmation email from riaya.ca, so it can be abused to email strangers (this
happened in December 2026). `src/lib/newsletter-guard.ts` stacks these checks:

- a hidden honeypot field and a 3-second minimum on the page — a failed check
  shows the normal "check your inbox" message and sends nothing;
- per visitor (nginx's `X-Real-IP`): 3 tries per 10 minutes, 10 per day;
- at most one confirmation email per address per 24 hours;
- at most `NEWSLETTER_DAILY_CONFIRM_CAP` (default 20) confirmation emails across
  the site per 24 hours. Past that the form asks people to try again tomorrow.

Sign-ups nobody confirms are deleted after 30 days by the daily purge job.

## Account administration

`/admin/users` lists every account with search and a role filter, and lets an
Admin change a role or suspend an account. Guard rails: you cannot change your
own role or suspend yourself, the last active Admin cannot be demoted or
suspended, and a role change is refused while the account still has bookings in
flight. Every change is written to `AdminAuditLog` with the actor, and the last
15 entries are shown on the page.

Changes take effect on the person's next page load, not their next sign-in.
The login token is kept for up to 30 days, so every request re-reads the
account's role and suspension (`jwt` callback in `src/lib/auth.ts`): a demoted
Admin loses the dashboard at once, and a suspended or deleted account is signed
out. A suspended account also can't sign in again; the login form says the
account is suspended, but only after a correct password, so the form can't be
used to find out which addresses are suspended.

### Admin-created accounts

`/admin/users` can also create a parent or sitter for someone who signed up by
phone or in person. No password is chosen for them: the account is created with
an unusable random hash and an emailed set-password link (7-day, single-use,
reusing the password-reset token table), so an Admin never handles someone
else's credentials. A sitter created this way gets a vetted `SitterProfile` with
the Admin-set rate but is **not** listed — listing stays a separate, deliberate
click, and the sitter dashboard treats them as vetted despite having no
application on file. Creation is audited (`create:PARENT` / `create:SITTER`),
fires the usual new-signup Admin alert, and the invite can be re-sent from the
list.

## Waiver text and the public policies page

The waiver/terms text is edited at `/admin/terms`. Saving never mutates an
existing `TermsVersion`: each save inserts a new version and deactivates the
previous one, because a booking stores the version it was accepted under
(alongside the timestamp, IP and user-agent) and rewriting that row would
silently change what a parent agreed to. Old versions stay readable on the page
with the number of bookings that accepted each.

`/policies` is the public, login-free page for the same rules. It renders live
`BusinessSettings` values and the active waiver text — minimum session length,
itemised fees, the payment options, the refund tiers (via
`refundPolicyLines()`), the intro call, the medical-data notice and the support
address — so it cannot drift from what the booking flow actually charges.

## Running late (late-pickup policy)

`src/lib/late-pickup.ts` holds the policy families see in the "Running late"
section of `/policies`: tell the sitter and Ri'aya early, the sitter stays and
releases children only to the parent or an adult named in advance, what it
costs (the extra-time rules below, using the same constants), escalation after
`LATE_PICKUP_ESCALATE_MINUTES` (30) without contact, and the repeated-lateness
rule (`LATE_PICKUP_REPEAT_COUNT` times in `LATE_PICKUP_REPEAT_DAYS`). Nothing
enforces the repeated-lateness rule automatically yet; Admins apply it by hand.

So parents accept it with each booking rather than only seeing it on a page,
`latePickupTermsClause()` is the matching waiver paragraph. Until the live
waiver contains it, `/admin/terms` pre-fills it at the end of the editor with a
notice; an Admin reviews it and publishes it as a new version. Code never
publishes waiver text by itself.

Waiver text is shown with `TermsDocument` (`/policies`, the booking form and
the admin version history): blank-line paragraphs, hard wraps joined, a short
first line as the title, `- ` lines as bullets, and a leading "Label." in bold.
It's plain text, exactly as stored, so what an Admin types is what is accepted.

## Extra time

When a session runs past the booked end, the sitter reports the time she
actually finished from the booking page ("Stayed longer than booked?"), and the
family is asked to pay for that time as its own small charge. The booking's
own price and payment never change.

- **Who and when:** the booking's sitter, or an Admin on her behalf, on a paid
  booking (`APPROVED`, `IN_PROGRESS` or `COMPLETED`), from the booked end until
  `EXTRA_TIME_REPORT_DAYS` (7) days later. One non-cancelled report per
  booking.
- **What's billed** (`src/lib/extra-time.ts`): the first
  `EXTRA_TIME_GRACE_MINUTES` (15) are free; past that the whole overrun is
  billed in `EXTRA_TIME_BLOCK_MINUTES` (30) blocks, rounded up. Up to
  `EXTRA_TIME_MAX_MINUTES` (6h); longer goes through Ri'aya.
- **Price:** the booking's sitter rate (`listedRateSnapshot`) plus the
  per-hour extra-child amount when that fee is hourly (a per-booking
  extra-child fee was already charged once), and Ri'aya's percentage on the
  sitter's time. Flat per-booking fees aren't charged again. Amounts are fixed
  on the `ExtraTimeRequest` when it's reported. Families see only the total.
- **Family:** gets a gentle email and, on the booking page, can pay by card (a
  separate PaymentIntent tagged `extraTimeId`, settled by
  `markExtraTimeCardPaid` from the browser or the Stripe webhook), say they'll
  e-Transfer, or query it ("Doesn't match what you remember?"). A query moves it
  to `DISPUTED`, emails Admins, and nothing is due meanwhile.
- **Admin** (`/admin/extra-time` lists them; actions are on the booking page):
  keep a queried charge (the family is asked again), cancel it, record an
  e-Transfer, and record sending the sitter her share. Each is audit-logged.
- **Sitter:** sees what she earns, can withdraw an unpaid report, and is
  emailed when the family pays. Her share is paid by Admin and recorded with
  "Mark sitter paid"; it is not part of the booking's Stripe payout.

The rule is shown on the policies page. Publish a new terms version
(`/admin/terms`) if the waiver/terms should mention it too.

## Kids check-in and care portal

Where Ri'aya looks after children in person, parents fill in `/check-in` on
their phone: children's names, ages and allergies, a phone number and email,
an emergency contact, and a short waiver. No account is needed. Each child then gets a QR
pass on the family's page (`/check-in/pass/<family token>`), reused every visit.

Staff run `/admin/care` on an iPad signed in as an Admin:

1. **Drop-off:** scan the pass (or find the child by name) and press Check in.
   The child is now under active care.
2. **Pick-up:** scan again. The screen shows the child's and parent's names.
   Confirm who is collecting them and press Check out.

Scanning never checks a child in or out by itself; someone always presses the
button. Every visit records who checked the child in and out, when, and who they
were handed to. Children from an earlier day who were never checked out stay on
the list with their date in red.

- **Emails to the parent** (`src/lib/care-notifications.ts`): the pass link after
  the form, then a note at each check-in and check-out with the time and, at
  check-out, who the child was handed to. They are best-effort and never block a
  check-in. Subjects never name the child, because the delivery log keeps them.
  Pass emails are capped (3 a day per address, 150 a day in all) because anyone
  can type any address into the form; past the cap the pass still shows on
  screen.
- **What the QR holds:** a link to `/care/<random token>`. A signed-in Admin is
  taken to the child's page; anyone else sees a generic message. The family page
  shows names and status, never allergies or phone numbers.
- **Who can see details:** Admins only. Opening them is recorded in the admin
  audit log, at most once an hour per Admin.
- **Storage:** everything personal is encrypted with `MEDICAL_ENCRYPTION_KEY`.
  The daily purge job deletes phone numbers, emails and allergies 60 days after the last
  check-in, and the pass then stops working. It skips a child who is in care.
  The signed waiver and visit records are kept.
- **Waiver:** the wording lives in `src/lib/event-waiver.ts`. Change
  `EVENT_WAIVER_VERSION` whenever it changes; each form stores the exact text it
  was signed against. `/admin/check-ins` lists the signed waivers.
- These pages are `noindex` and not in the sitemap. The per-visitor limit on the
  form is generous because families at a venue share one Wi-Fi address.
