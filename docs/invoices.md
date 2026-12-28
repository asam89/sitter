# Invoices to organizations

`/admin/invoices` bills organizations for event babysitting, such as a charity
that needs three sitters for a day. Parents never get one: their bookings are
paid on the site. Invoices aren't linked to bookings, Stripe or sitter payouts.

## How it works

1. **Invoice details** (`/admin/invoices/settings`): the business name, address,
   how to pay, and HST number. Entered once and printed on every invoice.
2. **New invoice**: the client, the date, and one line per event day (sitters,
   paid hours each, and the hourly charge). Leave hours blank for a flat item.
   It is saved as a draft with the next number (`INV-000001`).
3. **Send**: "Email to client" sends the PDF. "I'll send it myself" finalizes
   the invoice without emailing anyone.
4. **Get paid.** A card payment marks the invoice paid by itself. For anything
   else, such as an e-Transfer, press **Mark paid** when the money arrives.

| Status | Can be edited | Next |
| --- | --- | --- |
| Draft | Yes | Sent, void |
| Awaiting payment (`SENT`) | No | Paid, void, emailed again |
| Paid | No | Undo payment (not for a card payment) |
| Void | No | None |

"Make a copy" works from any status. To correct an invoice that already went
out, void it, copy it, and send the copy.

## Card payment

Each invoice has a "Let the client pay by card" switch, on by default. Sending
the invoice creates a private link, `/pay/<token>`, which goes on the PDF and in
the email. It opens Stripe Checkout for the exact total. It needs only
`STRIPE_SECRET_KEY` and the webhook that bookings already use; Stripe's own
Invoices product isn't involved.

- **Paid means Stripe says so.** `markInvoiceCardPaid()` re-reads the payment
  from Stripe. The webhook (`payment_intent.succeeded` with `invoiceId`) and the
  client returning to `/pay` both call it, and only the first one counts.
- **One checkout at a time.** The same Stripe session is reused while it's open,
  and closed when the invoice is voided or marked paid by hand.
- **Money that arrives anyway is recorded.** If a client manages to pay a voided
  invoice, or one already marked paid, it's kept as a card payment and Admins
  are told to check it. Refunds are made in Stripe.
- **The link shows** the client's name, what the invoice is for and the total.
  It never shows contact details, or what Ri'aya pays.
- Admins are emailed when a card payment arrives (`ADMIN_ALERT_INVOICE=false`
  turns this off).

## Rules

- **Our cost stays private.** "You pay" (`InvoiceLine.costCents`) and the margin
  are for Admins only. They must never appear on the PDF or in the email.
- **Sent invoices don't change.** Sending copies the invoice details into
  `Invoice.seller`, so later edits to the settings only affect drafts.
- **Never deleted.** Invoices are voided, so there are no unexplained gaps in
  the numbers.
- **What blocks sending:** no business address, no way to pay (neither payment
  instructions nor card), or HST
  charged with no HST number. HST is 0 unless an Admin enters a percentage; the
  site doesn't decide whether it applies.
- **Money** is whole cents (`src/lib/invoice-totals.ts`).
- **Email failures** are shown at once and the invoice goes back to a draft.
  They aren't queued for a re-send, because the queue stores text and would lose
  the attached PDF (see `docs/email-delivery.md`).
- **Letters**: the PDF font covers English and French. Anything else, such as
  Arabic script or emoji, is refused when the invoice is saved.
