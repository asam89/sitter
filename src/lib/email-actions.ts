"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session";
import { dismissFailedEmail, resendEmailNow } from "@/lib/email-outbox";

// Admin buttons on /admin/emails. The page shows the result, so these only
// act and refresh.

export async function adminResendEmail(id: string) {
  await requireRole("ADMIN");
  await resendEmailNow(id);
  revalidatePath("/admin/emails");
  revalidatePath("/admin");
}

export async function adminDismissEmail(id: string) {
  await requireRole("ADMIN");
  await dismissFailedEmail(id);
  revalidatePath("/admin/emails");
  revalidatePath("/admin");
}
