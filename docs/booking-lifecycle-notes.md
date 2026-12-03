# Booking Lifecycle — implementation notes

The end-to-end booking loop for Ri'aya Babysitters:

```
Sitter posts availability
  → Parent books an open slot          (REQUESTED, slot held)
  → Sitter notified (email + optional SMS/WhatsApp)
  → Sitter approves or declines        (APPROVED / DECLINED)
  → Parent pays into escrow            (still APPROVED, paidAt set)
  → Job occurs                         (IN_PROGRESS)
  → Completed & closed                 (COMPLETED, payout released, reviews unlock)
```

## Booking states

`REQUESTED → APPROVED (or DECLINED) → IN_PROGRESS → COMPLETED (or CANCELLED)`

| State | Meaning | Slot | Payment |
|-------|---------|------|---------|
| `REQUESTED` | Parent booked; awaiting sitter approval | `BOOKED` (held) | not charged |
| `APPROVED` | Sitter accepted at the Admin-set rate; full address released | `BOOKED` | parent pays into escrow |
| `DECLINED` | Sitter declined | back to `OPEN` | — |
| `IN_PROGRESS` | Job underway (approved + paid) | `BOOKED` | held |
| `COMPLETED` | Confirmed done; payout released; reviews unlock | `BOOKED` | released to sitter |
| `CANCELLED` | Cancelled before completion | back to `OPEN` | refund/charge per policy |

Legacy `CONFIRMED` bookings from the pre-lifecycle model are migrated to
`APPROVED` (with `approvedAt`/`addressReleasedAt` backfilled) in
`prisma/migrations/20260805120000_booking_lifecycle`.

## Rate ownership (unchanged — Admin only)

Sitters never enter, propose, or edit a rate anywhere. The figure shown to the
sitter on approval is read-only and comes from the Admin-set
`SitterProfile.listedPayRate` snapshotted onto the booking
(`listedRateSnapshot`, `baseAmount`, `rushFeeAmount`, `platformFeeAmount`,
`totalAmount`) at booking time. `SitterApplication.targetPayRate` remains
Admin-only reference data and is never surfaced to parents or used as a price.

## Notifications

- **Provider:** none configured — all channels run as **dev stubs** that log to
  the server console (`[email:stub]`, `[sms:stub]`, `[whatsapp:stub]`). Real
  providers drop in behind the existing `EmailProvider` / `SmsProvider` /
  `WhatsappProvider` interfaces in `src/lib/notifications.ts` via env vars
  (`EMAIL_PROVIDER`, `SMS_PROVIDER`, `WHATSAPP_PROVIDER`) — e.g. Twilio for
  SMS + WhatsApp. No secret is ever written to a Notification row or log.
- **Enabled channels:** Email is the baseline and always sent. SMS and WhatsApp
  are independent per-business toggles in Admin → Business rules
  (`notifySmsEnabled`, `notifyWhatsappEnabled`), **default off**.
- **Dispatch:** `src/lib/booking-notifications.ts` fans one event out to the
  recipient across every enabled channel and records a `Notification` audit row
  (`bookingId`, `recipientUserId`, `channel`, `status` = SENT/STUBBED/FAILED,
  `sentAt`) per attempt. Delivery/audit errors are swallowed so a notification
  failure can never break a booking state change.
- **Privacy:** notification bodies include the **city only** until approval.
  The full service address is released on approval and only ever through the
  authenticated booking page — never in a notification or a URL.

Events sent: `REQUESTED` (→ sitter), `APPROVED` (→ both), `DECLINED` (→ parent),
`COMPLETED` (→ both), `CANCELLED` (→ both).

## Completion confirmer (configurable)

`BusinessSettings.completionConfirmedBy` — **default `PARENT`**. With `PARENT`
the parent or an Admin can confirm completion; with `ADMIN` only an Admin can.
Completion releases the Stripe Connect transfer to the sitter's connected
account (mock/no-op when Stripe is not configured) and unlocks two-way reviews.

## Cancellation policy (configurable)

- `BusinessSettings.cancellationWindowHours` — **default 24**.
- `BusinessSettings.cancellationChargePercent` — **default 0** (no penalty).

A **paid** booking cancelled within the window incurs
`round(baseAmount * cancellationChargePercent / 100)`, stored on
`Booking.cancellationChargeAmount`. With the 0% default the mechanism is present
but never charges. Actual money movement (partial capture / refund) is a follow-up
once the business confirms a penalty policy.

## Reviews

Two-way `Review` model (`rating` 1–5 + optional comment), one per author per
booking, created only once the booking is `COMPLETED`.

## Availability

Listed sitters self-manage slots (add / edit / remove — edit & remove limited to
`OPEN` slots) from `/sitter/availability`. `AvailabilitySlot.isLastMinuteEligible`
lets a sitter opt a slot in for short-notice work; a booking inside
`lastMinuteThresholdHours` still flags last-minute and adds the rush fee. The
Admin `isListed` gate still governs whether a sitter's open slots are visible to
parents — this lifecycle does not change vetting/listing.

## Data model additions (all additive)

- `AvailabilitySlot.isLastMinuteEligible`
- `Booking`: `status` (new enum), `approvedAt`, `declinedAt`, `addressReleasedAt`,
  `startedAt`, `cancelledAt`, `cancellationChargeAmount`
- `Notification` model + `NotificationChannel` / `NotificationStatus` enums
- `Review` model
- `BusinessSettings`: `completionConfirmedBy` (+ `CompletionConfirmer` enum),
  `notifySmsEnabled`, `notifyWhatsappEnabled`, `cancellationWindowHours`,
  `cancellationChargePercent`

## Unresolved business decisions

1. Which notification provider (Twilio recommended for SMS+WhatsApp) and which
   channels to enable at launch — currently all stubbed, SMS/WhatsApp off.
2. Whether to require ADMIN completion confirmation (default is PARENT).
3. The cancellation penalty policy (window + percent) — mechanism ships at
   24h / 0%; and whether a late-cancel charge should trigger a Stripe partial
   capture vs. be advisory only.

## Changing a booking's time

Code: `src/lib/reschedule.ts` (rules) and `src/lib/reschedule-actions.ts`.
Both forms are two-step: **Review change** shows the old and new time and
total, then the person confirms.

**Parents** (Change time card on their booking page), up to the last-minute
threshold (default 12h) before both the current and the new start:

- **Requested** (sitter hasn't confirmed): moves at once; the sitter is told
  and approves the new time as part of approving the request.
- **Approved**: becomes a pending `BookingTimeChange`. The booking keeps its
  current time until the sitter (or an Admin) presses **Accept new time** on
  the booking page; **Decline** leaves it unchanged and tells the parent. The
  parent can withdraw it. One pending request per booking.
- A clash with another of the sitter's bookings is refused. Inside the cut-off
  the card tells them to contact Ri'aya.

**Admins** (Change time card) move it at once, any time before it starts. A
clash with another booking is a warning, not a block. Not available while a
parent's request is pending (answer it first) or while the shift is offered to
the sitter pool (withdraw the offer first).

What every move does:

- Keeps parent, sitter, status, waiver, payment, the agreed hourly rate
  (`listedRateSnapshot`) and the original rush-fee decision.
- Re-prices base, extra-child, late-night, overnight and platform fee from the
  new hours and current settings. Accepting a request re-checks price and
  clashes at that moment.
- A **paid** booking can only move if the total is unchanged; there is no
  partial refund or top-up. Otherwise Admin cancels and rebooks.
- Moves the booking's slot and carves the new hours out of the sitter's open
  blocks so they can't be booked twice. The old hours are not reopened; the
  sitter re-posts them if free.
- Resets the pre-session reminders for the new time and notifies the other
  side(s) (`RESCHEDULED`).

## Payment reminders (Admin)

An **approved, unpaid, upcoming** booking shows **Send payment reminder** under
its payment status (`src/lib/payment-reminder-actions.ts`). It emails (and
texts, where booking texts are enabled) the parent the time, sitter, number of
children and total, worded for where they are:

- Hasn't accepted the waiver or chosen how to pay: a link to the booking to
  accept the waiver and pay by card or e-Transfer.
- Chose e-Transfer and the money hasn't arrived: the amount, the e-Transfer
  address from Business rules and the booking reference to put in the message.

Each attempt is logged in `Notification`; the booking records the last send
and a count, shown under the button. A second reminder within 30 minutes is
refused so a double click or two Admins can't send it twice. Requested
bookings don't show the button: the parent can't pay until the sitter approves.
