// Kids in care: QR passes, and who is with Ri'aya right now. Server-only.
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/child-medical";
import {
  newCareToken,
  type CareDetails,
  type WaiverRecord,
} from "@/lib/event-check-in";
import { SITE_URL } from "@/lib/site";

export type CareChildView = {
  token: string;
  name: string;
  age: number;
  parentName: string;
  // Null once purged: the family has to fill in the form again.
  allergies: string | null;
  parentPhone: string | null;
  parentEmail: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  activeSince: Date | null;
};

const childInclude = {
  checkIn: { select: { waiver: true, details: true } },
  visits: { where: { checkedOutAt: null }, select: { checkedInAt: true } },
} as const;

function toView(child: {
  token: string;
  childIndex: number;
  checkIn: { waiver: string; details: string | null };
  visits: { checkedInAt: Date }[];
}): CareChildView {
  const waiver = JSON.parse(decrypt(child.checkIn.waiver)) as WaiverRecord;
  const details = child.checkIn.details
    ? (JSON.parse(decrypt(child.checkIn.details)) as CareDetails)
    : null;
  return {
    token: child.token,
    ...waiver.children[child.childIndex],
    parentName: waiver.parentName,
    allergies: details?.allergies[child.childIndex] ?? null,
    parentPhone: details?.parentPhone ?? null,
    parentEmail: details?.parentEmail ?? null,
    emergencyName: details?.emergencyName ?? null,
    emergencyPhone: details?.emergencyPhone ?? null,
    activeSince: child.visits[0]?.checkedInAt ?? null,
  };
}

// The QR holds only a link with a random token. Scanned by a stranger it says
// nothing about the child; scanned by a signed-in Admin it opens their page.
export function passQrSvg(token: string): Promise<string> {
  return QRCode.toString(`${SITE_URL}/care/${token}`, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 3,
  });
}

// Forms sent before passes existed have no child rows yet.
async function addMissingChildren(): Promise<void> {
  const rows = await prisma.eventCheckIn.findMany({
    where: { children: { none: {} } },
    select: { id: true, waiver: true },
  });
  for (const r of rows) {
    const waiver = JSON.parse(decrypt(r.waiver)) as WaiverRecord;
    await prisma.careChild.createMany({
      data: waiver.children.map((_, childIndex) => ({
        checkInId: r.id,
        childIndex,
        token: newCareToken(),
      })),
      skipDuplicates: true,
    });
  }
}

// Everyone in care now, and every child who could be checked in. Callers must
// have checked the viewer is an Admin.
export async function careBoard(): Promise<{
  active: CareChildView[];
  registered: CareChildView[];
}> {
  await addMissingChildren();
  // Two queries so a long register can never push a child in care off the list.
  const [active, registered] = await Promise.all([
    prisma.careChild.findMany({
      where: { visits: { some: { checkedOutAt: null } } },
      include: childInclude,
    }),
    prisma.careChild.findMany({
      where: {
        checkIn: { details: { not: null } },
        visits: { none: { checkedOutAt: null } },
      },
      include: childInclude,
      orderBy: { createdAt: "desc" },
      take: 1000,
    }),
  ]);
  return {
    active: active
      .map(toView)
      .sort((a, b) => a.name.localeCompare(b.name)),
    registered: registered.map(toView),
  };
}

export type VisitView = {
  id: string;
  childName: string;
  childToken: string;
  checkedInAt: Date;
  checkedInBy: string | null;
  checkedOutAt: Date | null;
  checkedOutBy: string | null;
  handedTo: string | null;
};

export async function recentVisits(opts: {
  token?: string;
  checkedOutSince?: Date;
}): Promise<VisitView[]> {
  const rows = await prisma.careVisit.findMany({
    where: {
      ...(opts.token && { child: { token: opts.token } }),
      ...(opts.checkedOutSince && {
        checkedOutAt: { gte: opts.checkedOutSince },
      }),
    },
    include: {
      child: { include: childInclude },
      checkedInBy: { select: { name: true } },
      checkedOutBy: { select: { name: true } },
    },
    orderBy: { checkedInAt: "desc" },
    take: 200,
  });
  return rows.map((v) => ({
    id: v.id,
    childName: toView(v.child).name,
    childToken: v.child.token,
    checkedInAt: v.checkedInAt,
    checkedInBy: v.checkedInBy?.name ?? null,
    checkedOutAt: v.checkedOutAt,
    checkedOutBy: v.checkedOutBy?.name ?? null,
    handedTo: v.handedTo ? decrypt(v.handedTo) : null,
  }));
}

export async function careChild(token: string): Promise<CareChildView | null> {
  const child = await prisma.careChild.findUnique({
    where: { token },
    include: childInclude,
  });
  return child ? toView(child) : null;
}

// The family's own pass page. Holding the link is the only check, so it gives
// back names and status but never allergies or phone numbers.
export async function familyPasses(familyToken: string) {
  const family = await prisma.eventCheckIn.findUnique({
    where: { familyToken },
    select: {
      details: true,
      children: { include: childInclude, orderBy: { childIndex: "asc" } },
    },
  });
  if (!family) return null;
  return {
    expired: family.details === null,
    children: family.children
      .map(toView)
      .map(({ token, name, activeSince }) => ({ token, name, activeSince })),
  };
}
