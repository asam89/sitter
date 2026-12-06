import { retryPendingEmails } from "@/lib/email-outbox";
import { runMaintenanceJob } from "@/lib/automations";

// Re-sends emails that couldn't go out the first time (see email-outbox.ts).
// Run every 10 minutes:
//   curl -fsS -X POST -H "x-maintenance-token: $MAINTENANCE_TOKEN" \
//     http://127.0.0.1:3003/api/maintenance/email-retry
// Token check and run tracking (/admin/automations) live in runMaintenanceJob.
export async function POST(req: Request) {
  return runMaintenanceJob(req, "email-retry", () => retryPendingEmails());
}

export async function GET(req: Request) {
  return POST(req);
}
