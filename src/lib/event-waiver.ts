// Waiver shown on the event check-in form. Change the version whenever the
// wording changes; each check-in also stores the text it was signed against.
// Kept free of server imports because the form (a client component) shows it.
export const EVENT_WAIVER_VERSION = "event-v1";

export const EVENT_WAIVER_POINTS = [
  "I am the parent or legal guardian of the children listed, or I have their permission to sign.",
  "I will stay at the event and pick my children up when activities end or if staff ask me to.",
  "I have listed all allergies and medical needs. Ri'aya staff do not give medication.",
  "In an emergency, staff may give first aid and call 911, and will contact me as soon as they can.",
  "I understand that play and group activities carry some risk of minor injury. To the extent the law allows, I accept that risk and release Ri'aya Babysitters Inc., its sitters and volunteers from claims arising from ordinary participation.",
];

export const EVENT_WAIVER_TEXT = EVENT_WAIVER_POINTS.join("\n");

export const MAX_CHECK_IN_CHILDREN = 6;
