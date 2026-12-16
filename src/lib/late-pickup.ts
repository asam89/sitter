import {
  EXTRA_TIME_BLOCK_MINUTES,
  EXTRA_TIME_GRACE_MINUTES,
} from "@/lib/extra-time";

// The "running late" policy: what a family should do when they'll be back
// after the booked end, what it costs, and what happens if nobody can be
// reached. The billing numbers come from extra-time.ts so this page, the
// sitter's extra-time form and the emails can never disagree.

// Late by more than this, with no word from the family, and the sitter
// escalates to Ri'aya.
export const LATE_PICKUP_ESCALATE_MINUTES = 30;
// Repeated lateness: this many pickups more than the grace period late within
// the window, and Ri'aya may change how the family books.
export const LATE_PICKUP_REPEAT_COUNT = 3;
export const LATE_PICKUP_REPEAT_DAYS = 90;

export type PolicyPart = { heading: string; items: string[] };

function blocksExample(): string {
  // 20 → one block; 40 → two blocks. Worked from the real constants.
  const one = EXTRA_TIME_GRACE_MINUTES + 5;
  const two = EXTRA_TIME_BLOCK_MINUTES + 10;
  const label = (m: number) => (m % 60 === 0 ? `${m / 60} hour` : `${m} minutes`);
  return `For example, ${one} minutes late is billed as ${label(EXTRA_TIME_BLOCK_MINUTES)}, and ${two} minutes late as ${label(2 * EXTRA_TIME_BLOCK_MINUTES)}.`;
}

export function latePickupPolicy(): PolicyPart[] {
  return [
    {
      heading: "If you're running late",
      items: [
        "Message your sitter and Ri'aya as soon as you know, before the booked end time, with your new arrival time.",
        "Your sitter will stay with your children until you, or an adult you named to us in advance, arrive. Ri'aya sitters never leave children alone and never hand them to anyone you haven't named.",
      ],
    },
    {
      heading: "What it costs",
      items: [
        `The first ${EXTRA_TIME_GRACE_MINUTES} minutes past the booked end are free.`,
        `After that, extra time is billed in ${EXTRA_TIME_BLOCK_MINUTES}-minute blocks at your booking's hourly rate. ${blocksExample()}`,
        "All of it goes to your sitter. You'll get the amount by email after the session and can pay by card or e-Transfer, or ask us about it if it doesn't match what you remember.",
      ],
    },
    {
      heading: "If your sitter can't stay",
      items: [
        "Sitters can have commitments after a booking. If yours can't stay longer, Ri'aya will help arrange cover, but please plan to be on time.",
      ],
    },
    {
      heading: "If we can't reach you",
      items: [
        `If you're more than ${LATE_PICKUP_ESCALATE_MINUTES} minutes late and haven't been in touch, your sitter will contact Ri'aya. We'll keep trying you and then any other contact you've given us.`,
        "If nobody can be reached and the children's safety requires it, Ri'aya may contact the appropriate authorities. This is a last resort.",
      ],
    },
    {
      heading: "Repeated late pickups",
      items: [
        `If a family is more than ${EXTRA_TIME_GRACE_MINUTES} minutes late ${LATE_PICKUP_REPEAT_COUNT} times within ${LATE_PICKUP_REPEAT_DAYS} days, Ri'aya may ask you to book extra time into future sessions, or pause new bookings until we've talked.`,
      ],
    },
  ];
}

// The paragraph added to the waiver so parents accept the policy with every
// booking, not just see it on a page. Published by an Admin at /admin/terms as
// a new version; earlier acceptances keep pointing at the version they accepted.
export function latePickupTermsClause(): string {
  return [
    "Late pickup. If you will return after the booked end time, you agree to tell your",
    "sitter and Ri'aya as soon as you know. Your sitter will stay with your children and",
    "will release them only to you or an adult you have named to Ri'aya in advance. The",
    `first ${EXTRA_TIME_GRACE_MINUTES} minutes past the booked end are free; after that, extra time is billed in`,
    `${EXTRA_TIME_BLOCK_MINUTES}-minute blocks at your booking's hourly rate, and you agree to pay it. If you are`,
    `more than ${LATE_PICKUP_ESCALATE_MINUTES} minutes late and cannot be reached, Ri'aya will try any other contact you`,
    "have given us and, as a last resort and only if the children's safety requires it,",
    "may contact the appropriate authorities. Repeated late pickups may lead Ri'aya to",
    "require extra time on future bookings or to pause new bookings.",
  ].join("\n");
}
