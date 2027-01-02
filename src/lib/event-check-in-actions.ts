"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { sendPassEmail } from "@/lib/care-notifications";
import { storeCheckIn } from "@/lib/event-check-in";
import { MAX_CHECK_IN_CHILDREN } from "@/lib/event-waiver";
import { looksAutomated, visitorIp } from "@/lib/newsletter-guard";
import { rateLimit } from "@/lib/rate-limit";
import { eventCheckInSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/sitter-profile-actions";

// On success, where the family's QR passes are.
export type CheckInResult = ActionResult & { passPath?: string };

export async function submitEventCheckIn(fd: FormData): Promise<CheckInResult> {
  // Unlike the newsletter, never pretend this worked: a parent who thinks their
  // child's allergy is on file when it isn't is the worst outcome here.
  if (looksAutomated(fd)) {
    return {
      ok: false,
      error: "That didn't go through. Wait a few seconds and press the button again.",
    };
  }
  // High, because every family at a venue can share one Wi-Fi address.
  const ip = visitorIp(headers()) ?? "unknown";
  if (!rateLimit(`check-in:${ip}`, 150, 60 * 60_000).allowed) {
    return { ok: false, error: "Too many check-ins right now. Please see our staff." };
  }

  const children = [];
  for (let i = 0; i < MAX_CHECK_IN_CHILDREN; i++) {
    if (!fd.has(`child.${i}.name`)) continue;
    const age = fd.get(`child.${i}.age`);
    children.push({
      name: fd.get(`child.${i}.name`),
      // Number("") is 0, which would record a blank age as a newborn.
      age: age === "" ? undefined : age,
      allergies: fd.get(`child.${i}.allergies`),
    });
  }
  const parsed = eventCheckInSchema.safeParse({
    parentName: fd.get("parentName"),
    parentPhone: fd.get("parentPhone"),
    parentEmail: fd.get("parentEmail"),
    emergencyName: fd.get("emergencyName"),
    emergencyPhone: fd.get("emergencyPhone"),
    children,
    waiverAccepted: fd.get("waiverAccepted") === "on",
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form.",
    };
  }

  const familyToken = await storeCheckIn(parsed.data);
  // Not awaited, so a slow email provider never holds up the parent.
  void sendPassEmail(parsed.data.parentEmail, familyToken);
  revalidatePath("/admin/check-ins");
  return { ok: true, passPath: `/check-in/pass/${familyToken}` };
}
