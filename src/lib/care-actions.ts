"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { encrypt } from "@/lib/child-medical";
import { careRetentionDate } from "@/lib/event-check-in";
import { requireRole } from "@/lib/session";
import type { ActionResult } from "@/lib/sitter-profile-actions";

export async function checkChildIn(token: string): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const child = await prisma.careChild.findUnique({
    where: { token: String(token) },
    include: { checkIn: { select: { familyToken: true, details: true } } },
  });
  if (!child) return { ok: false, error: "We don't recognise this pass." };
  if (!child.checkIn.details) {
    return {
      ok: false,
      error: "This pass has expired. Ask the parent to fill in the form again.",
    };
  }
  try {
    await prisma.$transaction([
      prisma.careVisit.create({
        data: {
          childId: child.id,
          activeKey: child.id,
          checkedInById: admin.id,
        },
      }),
      // Regular families keep a working pass; see familyToken in the schema.
      ...(child.checkIn.familyToken
        ? [
            prisma.eventCheckIn.update({
              where: { id: child.checkInId },
              data: { purgeAfter: careRetentionDate() },
            }),
          ]
        : []),
    ]);
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      return { ok: false, error: "This child is already checked in." };
    }
    throw e;
  }
  revalidatePath("/admin/care");
  return { ok: true };
}

export async function checkChildOut(
  token: string,
  handedTo: string,
): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const name = String(handedTo).trim().slice(0, 120);
  if (name.length < 2) {
    return { ok: false, error: "Enter who is picking this child up." };
  }
  const { count } = await prisma.careVisit.updateMany({
    where: { child: { token: String(token) }, checkedOutAt: null },
    data: {
      activeKey: null,
      checkedOutAt: new Date(),
      checkedOutById: admin.id,
      handedTo: encrypt(name),
    },
  });
  if (count === 0) {
    return { ok: false, error: "This child is not checked in." };
  }
  revalidatePath("/admin/care");
  return { ok: true };
}
