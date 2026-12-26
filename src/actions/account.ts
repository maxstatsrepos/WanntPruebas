"use server";

import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { AuthError, CredentialsSignin } from "next-auth";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { events, favorites, loginAttempts, users, watchHistory } from "@/db/schema";
import { getCurrentUser, requireUser, safeReturnTo, signIn, signOut } from "@/lib/auth";
import { DATA_SAVER_COOKIE } from "@/lib/data-saver";
import { isUuid } from "@/lib/events";
import { formError } from "@/lib/form";
import { isValidWhatsapp, normalizeWhatsapp } from "@/lib/whatsapp";
import type { FormState } from "@/types";

const name = z.string().trim().min(2, "Escribe tu nombre.").max(80, "Ese nombre es muy largo.");
const password = z
  .string()
  .min(8, "Usa 8 caracteres o más.")
  // bcrypt ignora todo lo que pase de 72 bytes.
  .refine((value) => Buffer.byteLength(value) <= 72, "Usa una contraseña más corta.");
const whatsapp = z
  .string()
  .transform(normalizeWhatsapp)
  .refine((value) => value === "" || isValidWhatsapp(value), "Revisa el número, le faltan o sobran dígitos.");

const registerSchema = z.object({
  name,
  email: z.string().trim().toLowerCase().pipe(z.email("Ese correo no parece válido.").max(200)),
  whatsapp,
  password,
});

export async function registerAction(_: FormState, data: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);
  const input = parsed.data;

  const created = await db
    .insert(users)
    .values({
      name: input.name,
      email: input.email,
      whatsappNumber: input.whatsapp || null,
      passwordHash: await bcrypt.hash(input.password, 10),
    })
    .onConflictDoNothing()
    .returning({ id: users.id });
  if (created.length === 0) {
    return { message: "Revisa los campos marcados.", errors: { email: "Ya hay una cuenta con ese correo. Prueba a entrar." } };
  }
  const next = safeReturnTo(data.get("volver"));
  try {
    await signIn("credentials", { email: input.email, password: input.password, redirectTo: "/", redirect: false });
  } catch (error) {
    if (error instanceof AuthError) return { message: "La cuenta ya está creada. Entra con tu correo y contraseña." };
    throw error;
  }
  redirect(next === "/" ? "/hoy" : next);
}

export async function loginAction(_: FormState, data: FormData): Promise<FormState> {
  const email = String(data.get("email") ?? "").trim().toLowerCase();
  try {
    await signIn("credentials", {
      email, password: data.get("password"), redirectTo: "/", redirect: false,
    });
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      return { message: error.code === "rate_limit"
        ? "Hubo varios intentos seguidos. Espera 15 minutos y vuelve a probar."
        : "El correo o la contraseña no coinciden. Revísalos y vuelve a intentar." };
    }
    if (error instanceof AuthError) return { message: "No pudimos abrir la sesión. Espera un momento y vuelve a intentar." };
    throw error;
  }
  const next = safeReturnTo(data.get("volver"));
  if (next !== "/") redirect(next);
  const [account] = await db.select({ role: users.role }).from(users).where(eq(users.email, email));
  redirect(account?.role === "admin" ? "/admin" : "/hoy");
}

export async function logoutAction() {
  await signOut({ redirect: false, redirectTo: "/" });
  redirect("/");
}

export async function updateProfileAction(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser("/perfil");
  const parsed = z.object({ name, whatsapp }).safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);
  await db
    .update(users)
    .set({ name: parsed.data.name, whatsappNumber: parsed.data.whatsapp || null })
    .where(eq(users.id, user.id));
  revalidatePath("/perfil");
  return { ok: true, message: "Datos guardados." };
}

export async function changePasswordAction(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser("/perfil");
  const parsed = z
    .object({ current: z.string().min(1, "Escribe tu contraseña actual.").max(200), password })
    .safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);

  const [row] = await db
    .select({ hash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id));
  if (!(await bcrypt.compare(parsed.data.current, row.hash))) {
    return { message: "Revisa los campos marcados.", errors: { current: "Esa no es tu contraseña actual." } };
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, user.isAdmin ? 12 : 10);
  const updated = await db.transaction(async (tx) => {
    const [saved] = await tx.update(users)
      .set({ passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(and(eq(users.id, user.id), eq(users.passwordHash, row.hash)))
      .returning({ id: users.id });
    if (!saved) return false;
    await tx.delete(loginAttempts).where(sql`starts_with(${loginAttempts.key}, ${`${user.email}|`})`);
    return true;
  });
  if (!updated) return { message: "La cuenta cambió en otro equipo. Actualiza antes de continuar." };
  try {
    await signIn("credentials", { email: user.email, password: parsed.data.password, redirectTo: "/", redirect: false });
  } catch (error) {
    if (error instanceof AuthError) redirect("/entrar?clave=nueva");
    throw error;
  }
  // Una petición nueva evita dibujar el panel con la versión previa de la cookie.
  const jar = await cookies();
  jar.set("wannt-cambio", user.id, { maxAge: 15, httpOnly: true, sameSite: "lax", path: "/perfil" });
  redirect("/perfil");
}

export async function toggleFavoriteAction(data: FormData) {
  const eventId = data.get("eventId");
  if (!isUuid(eventId)) return;
  const user = await requireUser(`/eventos/${eventId}`);
  const removed = await db
    .delete(favorites)
    .where(and(eq(favorites.userId, user.id), eq(favorites.eventId, eventId)))
    .returning({ id: favorites.id });
  if (removed.length === 0) {
    const [event] = await db.select({ id: events.id }).from(events).where(eq(events.id, eventId));
    if (event) await db.insert(favorites).values({ userId: user.id, eventId }).onConflictDoNothing();
  }
  revalidatePath(`/eventos/${eventId}`);
}

export async function recordWatchAction(eventId: string) {
  const user = await getCurrentUser();
  if (!user || !isUuid(eventId)) return;
  const [event] = await db.select({ id: events.id }).from(events).where(eq(events.id, eventId));
  if (!event) return;
  const watchedAt = new Date();
  await db
    .insert(watchHistory)
    .values({ userId: user.id, eventId, watchedAt })
    .onConflictDoUpdate({
      target: [watchHistory.userId, watchHistory.eventId],
      set: { watchedAt },
    });
}

export async function toggleDataSaverAction() {
  const jar = await cookies();
  if (jar.get(DATA_SAVER_COOKIE)?.value === "1") jar.delete(DATA_SAVER_COOKIE);
  else jar.set(DATA_SAVER_COOKIE, "1", { maxAge: 60 * 60 * 24 * 365, sameSite: "lax", path: "/" });
  revalidatePath("/", "layout");
}
