import bcrypt from "bcryptjs";
import { and, eq, gt, max, sql } from "drizzle-orm";
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { db } from "@/db";
import { loginAttempts, subscriptions, users } from "@/db/schema";
import { getAuthSecret } from "@/lib/auth-secret";
import type { CurrentUser } from "@/types";

const MAX_ATTEMPTS = 8;
const DUMMY_HASH = bcrypt.hashSync("sin-usuario", 10);
const credentials = z.object({
  email: z.string().trim().toLowerCase().min(3).max(200),
  password: z.string().min(1).max(200).refine((value) => Buffer.byteLength(value) <= 72),
});

class TryLater extends CredentialsSignin {
  code = "rate_limit";
}

async function registerAttempt(key: string) {
  const expired = sql`${loginAttempts.windowStart} < now() - interval '15 minutes'`;
  const [row] = await db.insert(loginAttempts).values({ key, count: 1 })
    .onConflictDoUpdate({
      target: loginAttempts.key,
      set: {
        count: sql`case when ${expired} then 1 else ${loginAttempts.count} + 1 end`,
        windowStart: sql`case when ${expired} then now() else ${loginAttempts.windowStart} end`,
      },
    }).returning({ count: loginAttempts.count });
  if (row.count > MAX_ATTEMPTS) throw new TryLater();
}

// En una vista previa HTTPS incrustada la cookie se aísla por sitio superior
// (CHIPS). En un dominio propio o en Railway, Auth.js usa SameSite=Lax normal.
async function previewCookie() {
  if (process.env.AUTH_URL || process.env.RAILWAY_PROJECT_ID || process.env.NEXT_PUBLIC_SITE_URL) return {};
  const request = await headers();
  const host = request.get("x-forwarded-host") || request.get("host");
  if (!host?.endsWith(".e2b.app") || request.get("x-forwarded-proto") !== "https") return {};
  return {
    cookies: {
      sessionToken: {
        name: "__Host-wannt.session-token",
        options: { httpOnly: true, secure: true, path: "/", sameSite: "none" as const, partitioned: true },
      },
    },
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth(async () => ({
  secret: await getAuthSecret(),
  trustHost: true,
  ...await previewCookie(),
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 90 },
  pages: { signIn: "/entrar", error: "/entrar" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = credentials.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;
        const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
        const key = `${email}|${ip}`;
        await registerAttempt(key);
        const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
        const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !valid) return null;
        await db.delete(loginAttempts).where(eq(loginAttempts.key, key));
        return { id: user.id, name: user.name, email: user.email, sessionVersion: user.sessionVersion };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.sv = (user as { sessionVersion?: number }).sessionVersion;
      }
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return Object.assign(session, { sessionVersion: token.sv });
    },
  },
}));

/** Revalida la vigencia en el servidor. No se confía en un rol tomado de la cookie. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  const version = (session as { sessionVersion?: number } | null)?.sessionVersion;
  if (!id || !version) return null;
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      whatsappNumber: users.whatsappNumber,
      createdAt: users.createdAt,
      role: users.role,
      premiumUntil: max(subscriptions.expiresAt),
    })
    .from(users)
    .leftJoin(subscriptions, and(
      eq(subscriptions.userId, users.id),
      eq(subscriptions.status, "active"),
      gt(subscriptions.expiresAt, new Date()),
    ))
    .where(and(eq(users.id, id), eq(users.sessionVersion, version)))
    .groupBy(users.id);
  if (!row) return null;
  const isAdmin = row.role === "admin";
  return {
    ...row, isAdmin,
    role: isAdmin ? "admin" : row.premiumUntil ? "premium" : "user",
    canWatchPremium: isAdmin || row.premiumUntil !== null,
  };
});

export async function requireUser(returnTo: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?volver=${encodeURIComponent(returnTo)}`);
  return user;
}

export async function requireAdmin() {
  const user = await requireUser("/admin");
  if (!user.isAdmin) redirect("/hoy");
  return user;
}

/** No aceptar destinos externos, rutas de la API ni bucles de login. */
export function safeReturnTo(value: unknown) {
  if (typeof value !== "string" || !/^\/(?:hoy|canales|eventos|suscripcion|planes|perfil|admin)(?:[/?#]|$)/.test(value)) return "/";
  try {
    const target = new URL(value, "https://wannt.invalid");
    if (target.origin !== "https://wannt.invalid" || target.pathname.startsWith("//") || target.pathname !== value.split(/[?#]/)[0]) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}
