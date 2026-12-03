import type { AvailabilitySlot, Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

// A booking can be changed in the app only while nothing has been charged and
// the session hasn't started. Once it's paid, a change means charging more or
// refunding part of a card payment, which is still handled by Ri'aya by hand.
export const CHANGEABLE_STATUSES = ["REQUESTED", "APPROVED"] as const;

export function canChangeBooking(
  booking: { status: string; paidAt: Date | null; dateTime: Date },
  now = new Date(),
): boolean {
  return (
    (CHANGEABLE_STATUSES as readonly string[]).includes(booking.status) &&
    !booking.paidAt &&
    booking.dateTime.getTime() > now.getTime()
  );
}

// Upper bound on blocks chained either side; real schedules have a handful.
const MAX_CHAIN = 50;

// The hours a booking may move within: its own BOOKED block plus every OPEN
// block of the same sitter that touches it end-to-end, chained both ways. The
// sitter published all of these hours, so moving inside them never needs her
// to re-approve, and it can never overlap another family's booking because
// only OPEN blocks are absorbed.
export async function availabilitySpan(
  db: Db,
  slot: Pick<AvailabilitySlot, "sitterProfileId" | "startTime" | "endTime">,
): Promise<{ start: Date; end: Date; openSlots: AvailabilitySlot[] }> {
  const openSlots: AvailabilitySlot[] = [];
  let start = slot.startTime;
  let end = slot.endTime;
  for (let i = 0; i < MAX_CHAIN; i++) {
    const before = await db.availabilitySlot.findFirst({
      where: {
        sitterProfileId: slot.sitterProfileId,
        status: "OPEN",
        endTime: start,
      },
    });
    if (!before) break;
    openSlots.push(before);
    start = before.startTime;
  }
  for (let i = 0; i < MAX_CHAIN; i++) {
    const after = await db.availabilitySlot.findFirst({
      where: {
        sitterProfileId: slot.sitterProfileId,
        status: "OPEN",
        startTime: end,
      },
    });
    if (!after) break;
    openSlots.push(after);
    end = after.endTime;
  }
  return { start, end, openSlots };
}
