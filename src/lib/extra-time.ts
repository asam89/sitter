import type {
  BusinessSettings,
  ExtraTimeRequest,
  ExtraTimeStatus,
} from "@prisma/client";

// Extra time: a sitter who stayed past the booked end reports when she
// actually finished, and the family is asked to pay for that time as its own
// small charge. These are the rules, kept in one place so the form, the
// emails and the policies page all say the same thing.

// Running a few minutes over is part of looking after children, so nothing is
// billed inside the grace period.
export const EXTRA_TIME_GRACE_MINUTES = 15;
// Past the grace period, the whole overrun is billed in these blocks, rounded
// up (20 minutes over → 30 minutes; 40 → 1 hour).
export const EXTRA_TIME_BLOCK_MINUTES = 30;
// Anything longer than this is a different arrangement, handled by Ri'aya.
export const EXTRA_TIME_MAX_MINUTES = 6 * 60;
// How long after the booked end a sitter can still report extra time.
export const EXTRA_TIME_REPORT_DAYS = 7;

// Requests in these states block a second one on the same booking.
export const ACTIVE_EXTRA_TIME: ExtraTimeStatus[] = [
  "PENDING",
  "DISPUTED",
  "PAID",
];

export function bookedEnd(booking: {
  dateTime: Date;
  durationHours: number;
}): Date {
  return new Date(booking.dateTime.getTime() + booking.durationHours * 3600_000);
}

export function billedMinutesFor(extraMinutes: number): number {
  if (extraMinutes <= EXTRA_TIME_GRACE_MINUTES) return 0;
  return (
    Math.ceil(extraMinutes / EXTRA_TIME_BLOCK_MINUTES) *
    EXTRA_TIME_BLOCK_MINUTES
  );
}

export type ExtraTimePrice = {
  billedMinutes: number;
  hourlyRate: number;
  extraChildHourly: number;
  sitterAmount: number;
  platformFeeAmount: number;
  totalAmount: number;
};

// Extra time is priced like more of the same session: the sitter's rate from
// the booking, plus the per-hour extra-child amount when that fee is hourly
// (a per-booking extra-child fee was already charged once on the booking), and
// Ri'aya's percentage on the sitter's time. Flat per-booking fees (a flat
// Ri'aya fee, late-night, overnight) were charged on the booking and aren't
// charged again.
export function extraTimePrice(
  booking: { listedRateSnapshot: number; numberOfChildren: number },
  settings: Pick<
    BusinessSettings,
    | "extraChildFeeAmount"
    | "extraChildFeeUnit"
    | "platformFeeType"
    | "platformFeeAmount"
  >,
  extraMinutes: number,
): ExtraTimePrice {
  const billedMinutes = billedMinutesFor(extraMinutes);
  const hours = billedMinutes / 60;
  const hourlyRate = booking.listedRateSnapshot;
  const extraChildHourly =
    settings.extraChildFeeUnit === "PER_HOUR"
      ? settings.extraChildFeeAmount * Math.max(0, booking.numberOfChildren - 1)
      : 0;
  const sitterAmount = Math.round((hourlyRate + extraChildHourly) * hours);
  const platformFeeAmount =
    settings.platformFeeType === "PERCENT"
      ? Math.round((hourlyRate * hours * settings.platformFeeAmount) / 100)
      : 0;
  return {
    billedMinutes,
    hourlyRate,
    extraChildHourly,
    sitterAmount,
    platformFeeAmount,
    totalAmount: sitterAmount + platformFeeAmount,
  };
}

// "1 hour", "30 minutes", "1 hour 30 minutes".
export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} hour${h === 1 ? "" : "s"}`);
  if (m > 0) parts.push(`${m} minute${m === 1 ? "" : "s"}`);
  return parts.join(" ") || "0 minutes";
}

// The rule in a sentence, for the sitter's form and the policies page.
export function extraTimeRuleText(): string {
  // Built with join rather than + on template literals: the production
  // minifier folded the constants and dropped the middle of the sentence.
  return [
    "If a session runs past the booked end, the first",
    String(EXTRA_TIME_GRACE_MINUTES),
    "minutes are on us. After that, the extra time is billed in",
    `${String(EXTRA_TIME_BLOCK_MINUTES)}-minute`,
    "blocks at the same rate as the booking.",
  ].join(" ");
}

export const EXTRA_TIME_STATUS_LABEL: Record<ExtraTimeStatus, string> = {
  PENDING: "Waiting for the family",
  DISPUTED: "Family has a question",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

export const EXTRA_TIME_STATUS_COLOR: Record<
  ExtraTimeStatus,
  "amber" | "red" | "green" | "slate"
> = {
  PENDING: "amber",
  DISPUTED: "red",
  PAID: "green",
  CANCELLED: "slate",
};

export type ExtraTimeView = Pick<
  ExtraTimeRequest,
  | "id"
  | "status"
  | "actualEndTime"
  | "extraMinutes"
  | "billedMinutes"
  | "sitterAmount"
  | "platformFeeAmount"
  | "totalAmount"
  | "sitterNote"
  | "parentNote"
  | "paymentMethod"
  | "paidAt"
  | "sitterPaidAt"
  | "sitterPaidNote"
  | "createdAt"
>;
