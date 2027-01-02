import { purgeExpiredMedical } from "@/lib/child-medical";
import { purgeExpiredCheckIns } from "@/lib/event-check-in";
import { runMaintenanceJob } from "@/lib/automations";
import { purgeUnconfirmedSubscribers } from "@/lib/newsletter-guard";

// Retention job for per-child medical notes, and for newsletter sign-ups that
// were never confirmed (an address that never agreed to anything). Call it on a schedule (e.g. a
// daily cron on the host):
//   curl -fsS -H "x-maintenance-token: $MAINTENANCE_TOKEN" \
//     https://riaya.ca/api/maintenance/purge-medical
// Token check and run tracking (/admin/automations) live in runMaintenanceJob.
export async function POST(req: Request) {
  return runMaintenanceJob(req, "purge-medical", async () => ({
    purged: await purgeExpiredMedical(),
    checkInsPurged: await purgeExpiredCheckIns(),
    unconfirmedSubscribersPurged: await purgeUnconfirmedSubscribers(),
  }));
}

export async function GET(req: Request) {
  return POST(req);
}
