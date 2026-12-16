import type { NextAuthOptions, Session } from "next-auth";
import type { Role } from "@prisma/client";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { SUSPENDED_ERROR } from "@/lib/auth-errors";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        const user = await prisma.user.findUnique({
          where: { email: credentials.email.toLowerCase() },
        });
        if (!user) return null;
        const ok = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!ok) return null;
        // Checked only after the password, so this can't be used to find out
        // which addresses have (suspended) accounts.
        if (user.suspended) throw new Error(SUSPENDED_ERROR);
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          suspended: user.suspended,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = (user as { id: string }).id;
        token.role = (user as { role: Role }).role;
        token.revoked = false;
        return token;
      }
      // The login token outlives any change an Admin makes, so re-read the
      // account on every request: a demoted Admin loses the dashboard and a
      // suspended or deleted account is signed out straight away, rather than
      // keeping their old access until the token expires (up to 30 days).
      if (token.uid && !token.revoked) {
        try {
          const fresh = await prisma.user.findUnique({
            where: { id: token.uid },
            select: { role: true, suspended: true },
          });
          if (!fresh || fresh.suspended) token.revoked = true;
          else token.role = fresh.role;
        } catch (e) {
          // A database blip shouldn't sign everyone out; the page itself will
          // fail on the same outage anyway.
          console.error(`[auth] could not re-check account: ${String(e).slice(0, 200)}`);
        }
      }
      return token;
    },
    async session({ session, token }) {
      // An empty session is treated as signed out by both getServerSession
      // and the client's useSession.
      if (token.revoked) return {} as Session;
      if (session.user) {
        session.user.id = token.uid as string;
        session.user.role = token.role as Role;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};
