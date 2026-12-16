// Abuse limits for the public newsletter sign-up. Server-only helpers, kept out
// of the "use server" module so they can't be called as actions.
//
// Why: in Dec 2026 a bot spread across cloud-hosting IPs used the elder-care
// waitlist form to send our confirmation email to hundreds of strangers (up to
// ten times each). Every one of those goes out from riaya.ca, so it hurts our
// sender reputation and can get the Resend account suspended. No single check
// stops a distributed bot, so several cheap ones stack up:
//   1. a hidden "honeypot" field and a minimum time on the page,
//   2. a per-visitor limit,
//   3. at most one confirmation email per address per day,
//   4. a ceiling on confirmation emails across the whole site per day.
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

// Name of the hidden field. Real visitors never see or fill it.
export const HONEYPOT_FIELD = "company";
// Hidden field the form fills with the time it was shown (ms since epoch).
export const STARTED_FIELD = "startedAt";

// Typing an address and pressing the button takes a person longer than this.
const MIN_FILL_MS = 3_000;
// A page left open longer than this is treated as stale, not as a person.
const MAX_FILL_MS = 24 * 60 * 60 * 1000;
export const ADDRESS_COOLDOWN_MS = 24 * 60 * 60 * 1000;
// Real sign-ups have been a handful a month, so this only bites during abuse.
export function dailyConfirmCap(): number {
  const n = Number(process.env.NEWSLETTER_DAILY_CONFIRM_CAP);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 20;
}
// Unconfirmed rows hold an address that never agreed to anything; don't keep it.
export const UNCONFIRMED_RETENTION_DAYS = 30;

// Filled honeypot, or submitted too fast / with no start time: almost
// certainly a script. Callers answer as if it worked and send nothing.
export function looksAutomated(fd: FormData, now = Date.now()): boolean {
  const trap = fd.get(HONEYPOT_FIELD);
  if (typeof trap === "string" && trap.trim() !== "") return true;
  const started = Number(fd.get(STARTED_FIELD));
  if (!Number.isFinite(started) || started <= 0) return true;
  const elapsed = now - started;
  return elapsed < MIN_FILL_MS || elapsed > MAX_FILL_MS;
}

// nginx sets X-Real-IP itself; X-Forwarded-For's first entry can be made up by
// the caller, so it is only a fallback (same as the sitter-search limit).
export function visitorIp(h: { get(name: string): string | null }): string | null {
  return (
    h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || null
  );
}

// 3 tries per 10 minutes and 10 per day from one visitor.
export function visitorAllowed(ip: string | null): boolean {
  const key = ip || "unknown";
  const short = rateLimit(`newsletter:10m:${key}`, 3, 10 * 60_000).allowed;
  const day = rateLimit(`newsletter:day:${key}`, 10, 24 * 60 * 60_000).allowed;
  return short && day;
}

export async function confirmationsSentToday(now = new Date()): Promise<number> {
  return prisma.newsletterSubscriber.count({
    where: { confirmSentAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
  });
}

// Deletes sign-ups nobody confirmed within the retention window. Confirmed and
// unsubscribed rows are kept (the latter is our record of the opt-out).
export async function purgeUnconfirmedSubscribers(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - UNCONFIRMED_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await prisma.newsletterSubscriber.deleteMany({
    where: { confirmedAt: null, unsubscribedAt: null, createdAt: { lt: cutoff } },
  });
  return count;
}
