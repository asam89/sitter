# Email delivery

Every real email (Resend) goes through `deliverEmail()` in
`src/lib/email-outbox.ts` and is recorded in the `EmailDelivery` table, so an
email that doesn't go out is retried and, failing that, seen by an Admin
instead of being lost.

## What happens to one email

1. **Sent on the spot.** Rate limits (429) are retried after Resend's
   `retry-after`; network errors, timeouts (15s) and Resend 5xx are retried
   twice, a second and three seconds apart.
2. **Sent** → recorded as `SENT` with Resend's email id (to look it up in the
   Resend dashboard). No body is stored.
3. **Still failing for a passing reason** (network, 5xx, rate limit) → stored
   as `RETRYING` with its body, and the caller is told it succeeded: it has
   been accepted for delivery. The `email-retry` job (every 10 minutes)
   re-sends it after 5 min, 15 min, 1 h, 3 h, 6 h and 12 h: 7 tries over
   about 22 hours.
4. **Refused by Resend** (4xx: a malformed address, a bad API key, an
   unverified sender) or out of retries → `FAILED`. Admins are alerted
   through `/admin/errors` (email, and text when Admin SMS alerts are on), and
   the email waits at **`/admin/emails`** with **Send again** and
   **Dismiss**. A refused send also throws to the caller, as before, so
   booking notifications still record `FAILED` on the booking.

## Time-sensitive emails are never queued

Password resets, account invites and sign-in codes carry a link or code that
is useless late and must not sit in the database. They pass
`retryLater: false` (or use `sendVerificationCode`): they get the on-the-spot
retries only, are never stored, and a failure throws at once so the person
(or the Admin, for invites) can try again.

## Privacy

- The body is stored only while the email still has to go out, and is
  cleared the moment it is sent.
- A `FAILED` email's body is cleared after 14 days (or on **Dismiss**).
- Error text is stored and logged with email addresses masked. Notification
  code logs failures without the recipient's address.
- Records are deleted after 90 days.

## Not covered

- Emails Resend accepted but the recipient's server later bounced. Those show
  as `SENT` here; see the Resend dashboard (search by the email id). A Resend
  webhook could feed bounces back into this table later.
- Stub mode (no `EMAIL_PROVIDER`): emails are only logged to the console and
  not recorded.
- SMS and WhatsApp are unchanged.

## Testing the retry path

Set `RESEND_API_URL` to a local fake that returns 500 (or drops the
connection) and send something; it shows as **Will retry** on `/admin/emails`.
Switch the fake to return 200 and call the job:

```bash
curl -fsS -X POST -H "x-maintenance-token: $MAINTENANCE_TOKEN" http://127.0.0.1:3100/api/maintenance/email-retry
```
