// Emails to a parent about their child's time in Ri'aya's care. Transactional,
// so no newsletter consent is involved. Never throws: an email problem must not
// stop a check-in or a hand-over.
//
// The delivery log keeps every subject line, so subjects never name a child.
// Allergies and phone numbers are never emailed.
import { careChild } from "@/lib/care";
import { maskEmails } from "@/lib/email-outbox";
import { time } from "@/lib/format";
import { appUrl } from "@/lib/newsletter";
import { getEmailProvider } from "@/lib/notifications";
import { rateLimit } from "@/lib/rate-limit";

const DAY = 24 * 60 * 60_000;
const SIGN_OFF = "\n\nRi'aya Babysitters\ninfo@riaya.ca";

async function send(to: string, subject: string, body: string) {
  try {
    await getEmailProvider().sendMessage(to, { subject, body: body + SIGN_OFF });
  } catch (e) {
    console.error(`[care] email failed: ${maskEmails(String(e)).slice(0, 200)}`);
  }
}

// Sent from a public form to whatever address was typed, which is how bots
// abused the newsletter form. So it's capped, and carries nothing the sender
// typed. The pass is on screen either way.
export async function sendPassEmail(
  to: string,
  familyToken: string,
): Promise<void> {
  if (!rateLimit(`care-pass:${to.toLowerCase()}`, 3, DAY).allowed) return;
  if (!rateLimit("care-pass:all", 150, DAY).allowed) {
    console.error("[care] daily pass-email cap reached; email not sent");
    return;
  }
  await send(
    to,
    "Your Ri'aya QR pass",
    "Assalamu alaikum,\n\n" +
      "Thank you for filling in the check-in form. Here is your QR pass, one " +
      "for each child:\n\n" +
      `${appUrl(`/check-in/pass/${familyToken}`)}\n\n` +
      "Show it to our staff at drop-off and again at pick-up. Please don't " +
      "forward this link.\n\n" +
      "If you didn't fill in this form, you can ignore this email.",
  );
}

export async function notifyParentOfVisit(
  token: string,
  visit: { kind: "in"; at: Date } | { kind: "out"; at: Date; handedTo: string },
): Promise<void> {
  try {
    const child = await careChild(token);
    if (!child?.parentEmail) return;
    const first = child.name.split(/\s+/)[0];
    if (visit.kind === "in") {
      await send(
        child.parentEmail,
        "Your child is checked in with Ri'aya",
        `Assalamu alaikum ${child.parentName},\n\n` +
          `${first} was checked in with our team at ${time(visit.at)}.\n\n` +
          "Please bring the same QR pass at pick-up. We'll email you again " +
          `when ${first} is checked out.`,
      );
    } else {
      await send(
        child.parentEmail,
        "Your child is checked out from Ri'aya",
        `Assalamu alaikum ${child.parentName},\n\n` +
          `${first} was checked out at ${time(visit.at)} and handed to ` +
          `${visit.handedTo}.\n\n` +
          "If that isn't right, speak to our staff on site right away.",
      );
    }
  } catch (e) {
    console.error(`[care] visit email failed: ${maskEmails(String(e)).slice(0, 200)}`);
  }
}
