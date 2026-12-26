import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loginAttempts, settings, users } from "@/db/schema";

/**
 * También se ejecuta si el sitio arrancó antes de recibir las variables de Railway.
 * Un redeploy normal NUNCA restaura la clave original sobre la elegida en el perfil.
 */
export async function bootstrapAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const resetId = process.env.ADMIN_RESET_ID?.trim();
  if (!email && !password) return;
  if (!email || !z.email().safeParse(email).success || !password || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error("Revisa ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 12 caracteres y máximo 72 bytes).");
  }

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(712027)`);
    const [account] = await tx.select({ id: users.id, role: users.role }).from(users).where(eq(users.email, email));
    if (account && account.role !== "admin") {
      throw new Error("ADMIN_EMAIL ya está en uso por una cuenta personal. Configura un correo distinto.");
    }

    const marker = `admin_reset:${email}`;
    if (account) {
      if (!resetId) return;
      const [previous] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, marker));
      const last = z.object({ id: z.string() }).safeParse(previous?.value);
      if (last.success && last.data.id === resetId) return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    if (!account) {
      await tx.insert(users).values({ name: "Administrador", email, passwordHash, role: "admin" });
    } else {
      await tx.update(users).set({ passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, account.id));
    }
    // Desbloquea únicamente esta cuenta. starts_with trata % y _ como texto literal.
    await tx.delete(loginAttempts).where(sql`starts_with(${loginAttempts.key}, ${`${email}|`})`);
    if (resetId) {
      const value = { id: resetId };
      await tx.insert(settings).values({ key: marker, value })
        .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
    }
  });
}
