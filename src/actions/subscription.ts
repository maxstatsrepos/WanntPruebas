"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { paymentMethodEnum, payments, plans, subscriptions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/events";
import { getSettings } from "@/lib/settings";
import { lockOpenPayment, rejectSubscription } from "@/lib/subscriptions";
import type { FormState } from "@/types";

/** Crea la solicitud (subscription + payment en "pending") y lleva a las instrucciones de pago. */
export async function subscribeAction(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser("/suscripcion");
  const planId = data.get("planId");
  if (!isUuid(planId)) return { message: "Ese plan no existe." };

  const [[plan], { paymentMethods }] = await Promise.all([
    db.select().from(plans).where(and(eq(plans.id, planId), eq(plans.isActive, true))),
    getSettings(),
  ]);
  if (!plan) return { message: "Ese plan ya no está disponible. Recarga la página." };
  const method = paymentMethods.find((item) => item.enabled);
  if (!method) {
    return { message: "Todavía no hay vías de pago configuradas. Vuelve a intentarlo más tarde." };
  }
  const price = {
    amount: method.currency === "USD" ? plan.priceUsd : plan.priceCup,
    currency: method.currency,
    method: method.method,
  };

  const subscriptionId = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(subscriptions)
      .values({ userId: user.id, planId })
      .onConflictDoNothing()
      .returning({ id: subscriptions.id });
    if (created) {
      await tx.insert(payments).values({ userId: user.id, subscriptionId: created.id, ...price });
      return created.id;
    }
    // Reintento o doble toque: nunca sustituir el plan de una solicitud ya enviada.
    const [pending] = await tx.select({ id: subscriptions.id }).from(subscriptions)
      .where(and(eq(subscriptions.userId, user.id), eq(subscriptions.status, "pending")));
    return pending?.id;
  });
  if (!subscriptionId) return { message: "No pudimos crear la solicitud. Inténtalo otra vez." };
  redirect(`/suscripcion/${subscriptionId}`);
}

/** El monto siempre se calcula en el servidor según la moneda de la vía de pago. */
export async function chooseMethodAction(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser("/perfil");
  const parsed = z
    .object({ subscriptionId: z.uuid(), method: z.enum(paymentMethodEnum.enumValues) })
    .safeParse(Object.fromEntries(data));
  if (!parsed.success) return { message: "Esa vía de pago no es válida." };
  const { subscriptionId, method } = parsed.data;

  const config = (await getSettings()).paymentMethods.find((m) => m.method === method && m.enabled);
  if (!config) return { message: "Esa vía de pago ya no está disponible." };
  const saved = await db.transaction(async (tx) => {
    const open = await lockOpenPayment(tx, subscriptionId, user.id);
    if (!open) return false;
    const [plan] = await tx.select().from(plans).where(eq(plans.id, open.planId));
    // Al mantener la misma moneda se respeta el importe ya acordado.
    const amount = config.currency === open.payment.currency
      ? open.payment.amount
      : config.currency === "USD" ? plan.priceUsd : plan.priceCup;
    await tx.update(payments).set({ method, currency: config.currency, amount })
      .where(eq(payments.id, open.payment.id));
    return true;
  });
  if (!saved) return { message: "El pago ya se revisó. Actualiza la página." };
  revalidatePath(`/suscripcion/${subscriptionId}`);
  return { ok: true };
}

export async function cancelRequestAction(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser("/perfil");
  const id = data.get("subscriptionId");
  if (!isUuid(id)) return { message: "Esa solicitud no existe." };
  const done = await rejectSubscription(id, { userId: user.id, notes: "Cancelada por el usuario." });
  if (!done) return { message: "Esta solicitud ya no está pendiente. Recarga la página." };
  redirect("/suscripcion");
}
