// Making sure every email actually goes out.
//
// Before this, an email that Resend rejected for a passing reason (their API
// briefly down, a network blip, a burst past the rate limit) was simply lost:
// the caller caught the error, logged a line, and nobody found out. Now every
// real send goes through deliverEmail(), which:
//
//   1. retries on the spot (rate limits, network errors, Resend 5xx),
//   2. records the result in EmailDelivery,
//   3. if it still didn't go through for a passing reason, keeps the email as
//      RETRYING and returns normally: it has been accepted for delivery, and
//      the email-retry job (every 10 minutes) keeps re-sending it with growing
//      gaps for about a day before giving up,
//   4. if Resend refuses it outright (a malformed address, a bad API key) or
//      the caller can't wait (password resets, sign-in codes), records FAILED
//      and throws, exactly as before, so the caller can say so.
//
// Anything FAILED alerts Admins and shows at /admin/emails, where it can be
// re-sent by hand once the cause is fixed.
//
// Privacy: the body is stored only while it still has to be sent, and is
// cleared the moment it goes through. Error text is stored with email
// addresses masked. Bodies of time-sensitive messages (they carry reset links
// or codes) are never stored.

import { prisma } from "@/lib/prisma";
import { recordServerError } from "@/lib/error-events";

const HOUR = 3_600_000;
const MINUTE = 60_000;

// Gap before each automatic re-send, by how many attempts have been made so
// far. Past the end of the list the email is marked FAILED (about 22 hours
// after it was first sent).
export const EMAIL_RETRY_DELAYS_MIN = [5, 15, 60, 180, 360, 720];
const MAX_ATTEMPTS = EMAIL_RETRY_DELAYS_MIN.length + 1;
// How long a FAILED email's body is kept for a manual re-send.
const FAILED_BODY_DAYS = 14;
// How long the delivery log is kept.
const LOG_DAYS = 90;
// The retry job claims an email for this long so two runs (or a run and an
// Admin's "Send again") can't send it twice.
const CLAIM_MS = 10 * MINUTE;

// Resend allows 10 requests per second per API key and rejects the rest with a
// 429. Broadcasts, team messages and sitter alerts send in tight loops, so every
// Resend request in this process waits for a shared slot at least
// RESEND_MIN_GAP_MS after the previous one (~6-7/s, leaving headroom for timer
// jitter). The slot chain is module-level so it holds across provider
// instances and concurrent callers (e.g. Promise.all over admins).
const RESEND_MIN_GAP_MS = 150;
const RESEND_MAX_RATE_RETRIES = 3;
// Network errors and Resend 5xx: two more tries a moment apart, then leave it
// to the retry job.
const RESEND_TRANSIENT_DELAYS_MS = [1000, 3000];
const RESEND_TIMEOUT_MS = 15_000;
let resendNextSlot = 0;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForResendSlot() {
  const now = Date.now();
  const slot = Math.max(now, resendNextSlot);
  resendNextSlot = slot + RESEND_MIN_GAP_MS;
  if (slot > now) await sleep(slot - now);
}

// How long to back off after a 429: Resend's retry-after (seconds) when given,
// otherwise a growing default.
function retryDelayMs(res: Response, attempt: number): number {
  const header = Number(res.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.min(header, 10) * 1000;
  return 1000 * (attempt + 1);
}

// Error text from Resend can quote the address; keep it out of the database
// and the logs (CLAUDE.md: never log other users' emails).
export function maskEmails(text: string): string {
  return text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "<email>");
}

export type ResendConfig = {
  apiKey: string;
  from: string;
  replyTo?: string;
};

export type EmailAttachment = { filename: string; content: string }; // base64

export type EmailContent = {
  to: string;
  subject: string;
  text: string;
  attachments?: EmailAttachment[];
};

type AttemptResult =
  | { ok: true; providerId: string | null }
  | { ok: false; transient: boolean; error: string };

// One send, with the on-the-spot retries. Never throws.
async function attemptResend(
  config: ResendConfig,
  email: EmailContent,
): Promise<AttemptResult> {
  const payload = JSON.stringify({
    from: config.from,
    to: email.to,
    subject: email.subject,
    text: email.text,
    ...(config.replyTo ? { reply_to: config.replyTo } : {}),
    ...(email.attachments?.length ? { attachments: email.attachments } : {}),
  });
  // Overridable only so the retry path can be exercised against a local fake.
  const url = process.env.RESEND_API_URL || "https://api.resend.com/emails";
  let rateRetries = 0;
  let transientRetries = 0;
  for (;;) {
    await waitForResendSlot();
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: payload,
        signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
      });
    } catch (e) {
      // Network failure or timeout. A timeout could in theory mean Resend got
      // it and the answer was lost; a rare duplicate beats a lost email.
      if (transientRetries < RESEND_TRANSIENT_DELAYS_MS.length) {
        await sleep(RESEND_TRANSIENT_DELAYS_MS[transientRetries++]);
        continue;
      }
      return {
        ok: false,
        transient: true,
        error: `Could not reach Resend: ${String(e instanceof Error ? e.message : e)}`,
      };
    }
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as {
        id?: unknown;
      } | null;
      return {
        ok: true,
        providerId: typeof data?.id === "string" ? data.id : null,
      };
    }
    // A 429 or 5xx means Resend didn't take the email, so retrying can't
    // deliver it twice.
    if (res.status === 429 && rateRetries < RESEND_MAX_RATE_RETRIES) {
      await res.body?.cancel().catch(() => {});
      await sleep(retryDelayMs(res, rateRetries++));
      continue;
    }
    if (
      res.status >= 500 &&
      transientRetries < RESEND_TRANSIENT_DELAYS_MS.length
    ) {
      await res.body?.cancel().catch(() => {});
      await sleep(RESEND_TRANSIENT_DELAYS_MS[transientRetries++]);
      continue;
    }
    const detail = await res.text().catch(() => "");
    return {
      ok: false,
      transient: res.status === 429 || res.status >= 500,
      error: `Resend send failed (${res.status}): ${detail}`,
    };
  }
}

function cleanError(error: string): string {
  return maskEmails(error).slice(0, 500);
}

// Recording must never stop or break a send.
async function record(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    console.error(
      `[email-outbox] could not record a delivery: ${cleanError(String(e))}`,
    );
  }
}

export type DeliverOptions = {
  // false for messages that are useless if late (password reset links, sign-in
  // codes): they're never queued or stored, and a failure throws at once so
  // the person can try again.
  retryLater?: boolean;
};

// Send one email through Resend and record it. Returns normally when the email
// was sent or has been queued for a re-send; throws when it can't be delivered.
export async function deliverEmail(
  config: ResendConfig,
  email: EmailContent,
  opts: DeliverOptions = {},
): Promise<void> {
  // Only the text is stored, so an email with a file attached can't be re-sent
  // later without losing it: it fails at once instead.
  const retryLater = opts.retryLater !== false && !email.attachments?.length;
  const result = await attemptResend(config, email);

  if (result.ok) {
    await record(() =>
      prisma.emailDelivery.create({
        data: {
          toAddress: email.to,
          subject: email.subject,
          status: "SENT",
          providerId: result.providerId,
          sentAt: new Date(),
        },
      }),
    );
    return;
  }

  const error = cleanError(result.error);
  if (result.transient && retryLater) {
    let queued = false;
    await record(async () => {
      await prisma.emailDelivery.create({
        data: {
          toAddress: email.to,
          subject: email.subject,
          body: email.text,
          status: "RETRYING",
          lastError: error,
          nextAttemptAt: new Date(Date.now() + EMAIL_RETRY_DELAYS_MIN[0] * MINUTE),
        },
      });
      queued = true;
    });
    // Only report success if it really is queued; otherwise the caller must
    // hear that it failed.
    if (queued) {
      console.warn(`[email-outbox] queued for retry: ${error}`);
      return;
    }
  } else {
    await record(() =>
      prisma.emailDelivery.create({
        data: {
          toAddress: email.to,
          subject: email.subject,
          // A refused email can be re-sent by hand once the cause is fixed;
          // time-sensitive ones are never stored.
          body: retryLater ? email.text : null,
          status: "FAILED",
          lastError: error,
        },
      }),
    );
    // A time-sensitive email that fails is in front of the person, who sees
    // the error and asks again, so only the others alert Admins. Not awaited:
    // the alert is itself an email, and the person shouldn't wait on it.
    if (retryLater) void alertFailed(1);
  }
  throw new Error(error);
}

async function alertFailed(count: number) {
  try {
    // Goes through /admin/errors, deduplicated per route, and on to Admins by
    // email and (when configured) text, so a dead email provider still gets
    // noticed.
    await recordServerError({
      route: "/admin/emails",
      message: `${count} email${count === 1 ? "" : "s"} could not be delivered. See /admin/emails.`,
    });
  } catch (e) {
    console.error(`[email-outbox] could not alert Admins: ${cleanError(String(e))}`);
  }
}

export function resendConfigFromEnv(): ResendConfig | null {
  if (process.env.EMAIL_PROVIDER !== "resend") return null;
  return {
    apiKey: process.env.RESEND_API_KEY ?? "",
    from:
      process.env.EMAIL_FROM ?? "Ri'aya Babysitters <onboarding@resend.dev>",
    replyTo: process.env.EMAIL_REPLY_TO || undefined,
  };
}

type ResendOutcome = "SENT" | "RETRYING" | "FAILED" | "SKIPPED";

// Re-send one stored email. `manual` is an Admin pressing "Send again", which
// also works on FAILED emails and doesn't wait for the schedule.
async function resendStored(
  config: ResendConfig,
  id: string,
  manual: boolean,
): Promise<ResendOutcome> {
  const now = new Date();
  // Claim it first, so the job and an Admin (or two job runs) can't send it
  // at the same time.
  const claimed = await prisma.emailDelivery.updateMany({
    where: {
      id,
      body: { not: null },
      OR: [{ claimedUntil: null }, { claimedUntil: { lt: now } }],
      ...(manual
        ? { status: { in: ["RETRYING", "FAILED"] } }
        : { status: "RETRYING", nextAttemptAt: { lte: now } }),
    },
    data: { claimedUntil: new Date(now.getTime() + CLAIM_MS) },
  });
  if (claimed.count === 0) return "SKIPPED";
  const row = await prisma.emailDelivery.findUnique({ where: { id } });
  if (!row?.body) return "SKIPPED";

  const result = await attemptResend(config, {
    to: row.toAddress,
    subject: row.subject,
    text: row.body,
  });
  const attempts = row.attempts + 1;

  if (result.ok) {
    await prisma.emailDelivery.update({
      where: { id },
      data: {
        status: "SENT",
        attempts,
        body: null,
        lastError: null,
        nextAttemptAt: null,
        claimedUntil: null,
        providerId: result.providerId,
        sentAt: new Date(),
      },
    });
    return "SENT";
  }

  const error = cleanError(result.error);
  // A manual re-send gets a fresh set of automatic retries if it's still a
  // passing problem; an automatic one keeps counting.
  const counted = manual ? 1 : attempts;
  if (result.transient && counted < MAX_ATTEMPTS) {
    const delay = EMAIL_RETRY_DELAYS_MIN[Math.min(counted, EMAIL_RETRY_DELAYS_MIN.length) - 1];
    await prisma.emailDelivery.update({
      where: { id },
      data: {
        status: "RETRYING",
        attempts,
        lastError: error,
        nextAttemptAt: new Date(Date.now() + delay * MINUTE),
        claimedUntil: null,
      },
    });
    return "RETRYING";
  }
  await prisma.emailDelivery.update({
    where: { id },
    data: {
      status: "FAILED",
      attempts,
      lastError: error,
      nextAttemptAt: null,
      claimedUntil: null,
    },
  });
  return "FAILED";
}

// The email-retry job: re-send what's due, then tidy up old records.
export async function retryPendingEmails() {
  const config = resendConfigFromEnv();
  // "failures" is the key /admin/automations reads to flag a run.
  const counts = { sent: 0, stillRetrying: 0, failures: 0, purged: 0 };
  if (config) {
    const due = await prisma.emailDelivery.findMany({
      where: { status: "RETRYING", nextAttemptAt: { lte: new Date() } },
      orderBy: { createdAt: "asc" },
      select: { id: true },
      take: 200,
    });
    for (const { id } of due) {
      const outcome = await resendStored(config, id, false);
      if (outcome === "SENT") counts.sent++;
      else if (outcome === "RETRYING") counts.stillRetrying++;
      else if (outcome === "FAILED") counts.failures++;
    }
    if (counts.failures > 0) await alertFailed(counts.failures);
  }

  const now = Date.now();
  const cleared = await prisma.emailDelivery.updateMany({
    where: {
      status: "FAILED",
      body: { not: null },
      createdAt: { lt: new Date(now - FAILED_BODY_DAYS * 24 * HOUR) },
    },
    data: { body: null },
  });
  const deleted = await prisma.emailDelivery.deleteMany({
    where: { createdAt: { lt: new Date(now - LOG_DAYS * 24 * HOUR) } },
  });
  counts.purged = cleared.count + deleted.count;
  return counts;
}

// Admin's "Send again" on one email.
export async function resendEmailNow(id: string): Promise<ResendOutcome> {
  const config = resendConfigFromEnv();
  if (!config) return "SKIPPED";
  return resendStored(config, id, true);
}

// Admin's "Dismiss": the cause is dealt with some other way (phoned them,
// wrong address). Drops the stored body; the record stays as FAILED.
export async function dismissFailedEmail(id: string): Promise<boolean> {
  const r = await prisma.emailDelivery.updateMany({
    where: { id, status: "FAILED" },
    data: { body: null },
  });
  return r.count > 0;
}

export const EMAIL_DELIVERY_LIMITS = {
  maxAttempts: MAX_ATTEMPTS,
  failedBodyDays: FAILED_BODY_DAYS,
  logDays: LOG_DAYS,
};
