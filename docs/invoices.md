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
4. **Mark paid** when the money arrives. Clients pay directly, for example by
   e-Transfer; there is no card payment.

| Status | Can be edited | Next |
| --- | --- | --- |
| Draft | Yes | Sent, void |
| Awaiting payment (`SENT`) | No | Paid, void, emailed again |
| Paid | No | Undo payment |
| Void | No | None |

"Make a copy" works from any status. To correct an invoice that already went
out, void it, copy it, and send the copy.

## Rules

- **Our cost stays private.** "You pay" (`InvoiceLine.costCents`) and the margin
  are for Admins only. They must never appear on the PDF or in the email.
- **Sent invoices don't change.** Sending copies the invoice details into
  `Invoice.seller`, so later edits to the settings only affect drafts.
- **Never deleted.** Invoices are voided, so there are no unexplained gaps in
  the numbers.
- **What blocks sending:** no business address, no payment instructions, or HST
  charged with no HST number. HST is 0 unless an Admin enters a percentage; the
  site doesn't decide whether it applies.
- **Money** is whole cents (`src/lib/invoice-totals.ts`).
- **Email failures** are shown at once and the invoice goes back to a draft.
  They aren't queued for a re-send, because the queue stores text and would lose
  the attached PDF (see `docs/email-delivery.md`).
- **Letters**: the PDF font covers English and French. Anything else, such as
  Arabic script or emoji, is refused when the invoice is saved.
