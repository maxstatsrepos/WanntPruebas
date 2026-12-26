import { and, asc, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { payments, plans, subscriptions, users } from "@/db/schema";
import type { SubscriptionStatus } from "@/types";

/** Texto buscado, con los comodines de LIKE escapados. */
export const likePattern = (query: string) => `%${query.replace(/[\\%_]/g, "\\$&")}%`;

export function listSubscriptions(filter: { status?: SubscriptionStatus; query?: string; limit?: number }) {
  const pattern = filter.query ? likePattern(filter.query) : null;
  return db
    .select({
      id: subscriptions.id,
      status: subscriptions.status,
      startedAt: subscriptions.startedAt,
      expiresAt: subscriptions.expiresAt,
      createdAt: subscriptions.createdAt,
      notes: subscriptions.notes,
      planName: plans.name,
      durationDays: plans.durationDays,
      userName: users.name,
      userEmail: users.email,
      userWhatsapp: users.whatsappNumber,
      amount: payments.amount,
      currency: payments.currency,
      method: payments.method,
      proofUrl: payments.proofUrl,
      paymentStatus: payments.status,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .innerJoin(users, eq(users.id, subscriptions.userId))
    .innerJoin(payments, eq(payments.subscriptionId, subscriptions.id))
    .where(
      and(
        filter.status ? eq(subscriptions.status, filter.status) : undefined,
        pattern
          ? or(
              ilike(sql`${subscriptions.id}::text`, pattern),
              ilike(users.name, pattern),
              ilike(users.email, pattern),
            )
          : undefined,
      ),
    )
    // Las pendientes salen por orden de llegada; el historial, de lo más nuevo a lo más viejo.
    .orderBy(filter.status === "pending" ? asc(subscriptions.createdAt) : desc(subscriptions.createdAt))
    .limit(filter.limit ?? 100);
}

export type AdminSubscription = Awaited<ReturnType<typeof listSubscriptions>>[number];

export async function countPending() {
  const [row] = await db
    .select({ total: count() })
    .from(subscriptions)
    .where(eq(subscriptions.status, "pending"));
  return row.total;
}
