import { cache } from "react";
import { getServerSession } from "next-auth";
import type { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";

// Each session check now reads the account from the database (see the jwt
// callback in auth.ts), so share one result across a single page render.
export const getSession = cache(() => getServerSession(authOptions));

export async function requireUser() {
  const session = await getSession();
  if (!session?.user) redirect("/login");
  return session.user;
}

export async function requireRole(...roles: Role[]) {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/");
  return user;
}
