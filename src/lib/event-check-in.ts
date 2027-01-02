import { prisma } from "@/lib/prisma";
import { MEDICAL_RETENTION_DAYS, decrypt, encrypt } from "@/lib/child-medical";
import { EVENT_WAIVER_TEXT, EVENT_WAIVER_VERSION } from "@/lib/event-waiver";
import type { EventCheckInInput } from "@/lib/validation";

type WaiverRecord = {
  parentName: string;
  children: { name: string; age: number }[];
};
type Details = {
  parentPhone: string;
  emergencyName: string;
  emergencyPhone: string;
  allergies: string[]; // same order as WaiverRecord.children
};

export type CheckInView = WaiverRecord & {
  id: string;
  createdAt: Date;
  details: Details | null; // null once purged
};

export async function storeCheckIn(input: EventCheckInInput): Promise<void> {
  const waiver: WaiverRecord = {
    parentName: input.parentName,
    children: input.children.map(({ name, age }) => ({ name, age })),
  };
  const details: Details = {
    parentPhone: input.parentPhone,
    emergencyName: input.emergencyName,
    emergencyPhone: input.emergencyPhone,
    allergies: input.children.map((c) => c.allergies),
  };
  await prisma.eventCheckIn.create({
    data: {
      waiver: encrypt(JSON.stringify(waiver)),
      details: encrypt(JSON.stringify(details)),
      waiverVersion: EVENT_WAIVER_VERSION,
      waiverText: EVENT_WAIVER_TEXT,
      purgeAfter: new Date(
        Date.now() + MEDICAL_RETENTION_DAYS * 24 * 3600 * 1000,
      ),
    },
  });
}

// Callers must have checked the viewer is an Admin.
export async function listCheckIns(adminId: string): Promise<CheckInView[]> {
  // The page is refreshed all day at an event, so one audit row an hour.
  const action = "event-check-ins:viewed";
  const recent = await prisma.adminAuditLog.findFirst({
    where: {
      actorId: adminId,
      action,
      createdAt: { gte: new Date(Date.now() - 3600 * 1000) },
    },
    select: { id: true },
  });
  if (!recent) {
    await prisma.adminAuditLog.create({
      data: { actorId: adminId, targetUserId: adminId, action },
    });
  }

  const rows = await prisma.eventCheckIn.findMany({
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    ...(JSON.parse(decrypt(r.waiver)) as WaiverRecord),
    details: r.details ? (JSON.parse(decrypt(r.details)) as Details) : null,
  }));
}

// Clears phones and allergies past retention; the signed waiver stays.
export async function purgeExpiredCheckIns(now = new Date()): Promise<number> {
  const { count } = await prisma.eventCheckIn.updateMany({
    where: { purgeAfter: { lte: now }, details: { not: null } },
    data: { details: null },
  });
  return count;
}
