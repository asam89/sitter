import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { MEDICAL_RETENTION_DAYS, decrypt, encrypt } from "@/lib/child-medical";
import { EVENT_WAIVER_TEXT, EVENT_WAIVER_VERSION } from "@/lib/event-waiver";
import type { EventCheckInInput } from "@/lib/validation";

// 128 random bits: the tokens are the only thing protecting a family's page.
export const newCareToken = () => randomBytes(16).toString("base64url");

export type WaiverRecord = {
  parentName: string;
  children: { name: string; age: number }[];
};
export type CareDetails = {
  parentPhone: string;
  parentEmail?: string; // missing on forms sent before we asked for it
  emergencyName: string;
  emergencyPhone: string;
  allergies: string[]; // same order as WaiverRecord.children
};

export type CheckInView = WaiverRecord & {
  id: string;
  createdAt: Date;
  details: CareDetails | null; // null once purged
};

export function careRetentionDate(now = Date.now()): Date {
  return new Date(now + MEDICAL_RETENTION_DAYS * 24 * 3600 * 1000);
}

// Returns the token for the family's pass page.
export async function storeCheckIn(input: EventCheckInInput): Promise<string> {
  const familyToken = newCareToken();
  const waiver: WaiverRecord = {
    parentName: input.parentName,
    children: input.children.map(({ name, age }) => ({ name, age })),
  };
  const details: CareDetails = {
    parentPhone: input.parentPhone,
    parentEmail: input.parentEmail,
    emergencyName: input.emergencyName,
    emergencyPhone: input.emergencyPhone,
    allergies: input.children.map((c) => c.allergies),
  };
  await prisma.eventCheckIn.create({
    data: {
      familyToken,
      children: {
        create: input.children.map((_, childIndex) => ({
          childIndex,
          token: newCareToken(),
        })),
      },
      waiver: encrypt(JSON.stringify(waiver)),
      details: encrypt(JSON.stringify(details)),
      waiverVersion: EVENT_WAIVER_VERSION,
      waiverText: EVENT_WAIVER_TEXT,
      purgeAfter: careRetentionDate(),
    },
  });
  return familyToken;
}

// Opening children's details is recorded. Staff refresh all day at an event, so
// one row per Admin an hour.
export async function auditCareView(adminId: string): Promise<void> {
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
}

// Callers must have checked the viewer is an Admin.
export async function listCheckIns(adminId: string): Promise<CheckInView[]> {
  await auditCareView(adminId);
  const rows = await prisma.eventCheckIn.findMany({
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    ...(JSON.parse(decrypt(r.waiver)) as WaiverRecord),
    details: r.details ? (JSON.parse(decrypt(r.details)) as CareDetails) : null,
  }));
}

// Clears phones, emails and allergies past retention; the signed waiver stays.
export async function purgeExpiredCheckIns(now = new Date()): Promise<number> {
  const { count } = await prisma.eventCheckIn.updateMany({
    where: {
      purgeAfter: { lte: now },
      details: { not: null },
      // Never lose the allergies of a child who is with us right now.
      children: { none: { visits: { some: { checkedOutAt: null } } } },
    },
    data: { details: null },
  });
  return count;
}
