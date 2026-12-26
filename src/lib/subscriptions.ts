import { and, eq, gt, inArray, lte, max, notExists, sql } from "drizzle-orm";
import { db } from "@/db";
import { payments, plans, subscriptions, users } from "@/db/schema";

const DAY_MS = 86_400_000;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function activeFor(tx: Tx | typeof db, userId: string | typeof users.id, now: Date) {
  return tx
    .select({ until: max(subscriptions.expiresAt) })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.status, "active"),
        gt(subscriptions.expiresAt, now),
      ),
    );
}

/** Marca las vencidas y devuelve a "user" a quien ya no tiene nada vigente. */
export async function expireOverdue() {
  const now = new Date();
  const expired = await db
    .update(subscriptions)
    .set({ status: "expired" })
    .where(and(eq(subscriptions.status, "active"), lte(subscriptions.expiresAt, now)))
    .returning({ userId: subscriptions.userId });
  if (expired.length === 0) return;
  await db
    .update(users)
    .set({ role: "user" })
    .where(
      and(
        inArray(users.id, expired.map((row) => row.userId)),
        eq(users.role, "premium"),
        notExists(
          db
            .select({ one: sql`1` })
            .from(subscriptions)
            .where(
              and(
                eq(subscriptions.userId, users.id),
                eq(subscriptions.status, "active"),
                gt(subscriptions.expiresAt, now),
              ),
            ),
        ),
      ),
    );
}

/** Todos los cambios de un usuario toman el mismo bloqueo que la aprobación.
 * Así una pestaña desactualizada no puede modificar un pago ya verificado. */
export async function lockOpenPayment(tx: Tx, subscriptionId: string, userId: string) {
  const [request] = await tx.select({ planId: subscriptions.planId })
    .from(subscriptions)
    .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userId, userId), eq(subscriptions.status, "pending")))
    .for("update");
  if (!request) return null;
  const [payment] = await tx.select().from(payments)
    .where(and(eq(payments.subscriptionId, subscriptionId), eq(payments.userId, userId))).for("update");
  if (!payment || payment.status === "verified") return null;
  return { planId: request.planId, payment };
}

/** Activa una solicitud pendiente. Si el usuario renueva antes de tiempo, los días se suman. */
export async function approveSubscription(id: string, adminId: string, notes: string | null) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        userId: subscriptions.userId,
        status: subscriptions.status,
        durationDays: plans.durationDays,
      })
      .from(subscriptions)
      .innerJoin(plans, eq(plans.id, subscriptions.planId))
      .where(eq(subscriptions.id, id))
      .for("update", { of: subscriptions });
    if (!row || row.status !== "pending") return null;

    const now = new Date();
    const [current] = await activeFor(tx, row.userId, now);
    const startedAt = current?.until ?? now;
    const expiresAt = new Date(startedAt.getTime() + row.durationDays * DAY_MS);

    await tx
      .update(subscriptions)
      .set({ status: "active", startedAt, expiresAt, verifiedByAdminId: adminId, notes })
      .where(eq(subscriptions.id, id));
    await tx
      .update(payments)
      .set({ status: "verified", verifiedAt: now })
      .where(eq(payments.subscriptionId, id));
    await tx
      .update(users)
      .set({ role: "premium" })
      .where(and(eq(users.id, row.userId), eq(users.role, "user")));
    return expiresAt;
  });
}

/** Cierra una solicitud pendiente (rechazo del admin o cancelación del propio usuario). */
export async function rejectSubscription(
  id: string,
  options: { adminId?: string; userId?: string; notes: string },
) {
  return db.transaction(async (tx) => {
    if (options.userId && !(await lockOpenPayment(tx, id, options.userId))) return false;
    const [row] = await tx
      .update(subscriptions)
      .set({ status: "rejected", verifiedByAdminId: options.adminId ?? null, notes: options.notes })
      .where(
        and(
          eq(subscriptions.id, id),
          eq(subscriptions.status, "pending"),
          options.userId ? eq(subscriptions.userId, options.userId) : undefined,
        ),
      )
      .returning({ id: subscriptions.id });
    if (!row) return false;
    await tx
      .update(payments)
      .set({ status: "rejected", verifiedAt: null })
      .where(eq(payments.subscriptionId, id));
    return true;
  });
}

/** Da de baja una suscripción activa antes de que venza. */
export async function revokeSubscription(id: string, adminId: string, notes: string) {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx
      .update(subscriptions)
      .set({ status: "expired", expiresAt: now, verifiedByAdminId: adminId, notes })
      .where(and(eq(subscriptions.id, id), eq(subscriptions.status, "active")))
      .returning({ userId: subscriptions.userId });
    if (!row) return false;
    const [current] = await activeFor(tx, row.userId, now);
    if (!current?.until) {
      await tx
        .update(users)
        .set({ role: "user" })
        .where(and(eq(users.id, row.userId), eq(users.role, "premium")));
    }
    return true;
  });
}
