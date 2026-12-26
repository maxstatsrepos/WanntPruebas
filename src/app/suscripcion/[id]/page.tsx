import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cancelRequestAction } from "@/actions/subscription";
import { AutoRefresh } from "@/components/auto-refresh";
import { ConfirmAction } from "@/components/form";
import { PaymentInstructions } from "@/components/payment-instructions";
import { Badge, ButtonLink, Notice, Wrap } from "@/components/ui";
import { db } from "@/db";
import { payments, plans, subscriptions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/events";
import { formatDate } from "@/lib/format";
import { SUBSCRIPTION_STATUS } from "@/lib/labels";
import { getSettings } from "@/lib/settings";
import { subscriptionCode } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Tu suscripción", robots: { index: false } };

export default async function SubscriptionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/suscripcion/${id}`);
  if (!isUuid(id)) notFound();
  const [[row], settings] = await Promise.all([
    db
      .select({ subscription: subscriptions, plan: plans, payment: payments })
      .from(subscriptions)
      .innerJoin(plans, eq(plans.id, subscriptions.planId))
      .innerJoin(payments, eq(payments.subscriptionId, subscriptions.id))
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, user.id))),
    getSettings(),
  ]);
  if (!row) notFound();
  const { subscription, plan, payment } = row;
  const expired =
    subscription.status === "active" && subscription.expiresAt !== null && subscription.expiresAt <= new Date();
  const verified = subscription.status === "pending" && payment.status === "verified";
  const status = verified
    ? { tone: "ok" as const, text: "Pago verificado" }
    : SUBSCRIPTION_STATUS[expired ? "expired" : subscription.status];

  return (
    <Wrap className="max-w-3xl!">
      <Badge tone={status.tone}>{status.text}</Badge>
      <h1 className="mt-3 text-3xl">Plan {plan.name}</h1>
      <p className="mt-2 text-polvo">Código {subscriptionCode(id)}, {plan.durationDays} días de acceso</p>

      {verified ? (
        <div className="mt-7 flex flex-col items-start gap-6">
          <AutoRefresh />
          <Notice tone="ok">Tu pago está verificado. Falta activar la suscripción. No tienes que volver a pagar ni enviar otro comprobante.</Notice>
          <ButtonLink href="/hoy" variant="secondary">Ver la jornada</ButtonLink>
        </div>
      ) : subscription.status === "pending" ? (
        <>
          <AutoRefresh />
          <div className="mb-10 mt-6">
            {payment.status === "rejected" ? (
              <Notice tone="bad">
                No pudimos confirmar el pago con lo que mandaste. Revisa los datos y envía otra captura.
              </Notice>
            ) : (
              <Notice>Sigue los tres pasos. Cuando revisemos el pago, tu cuenta queda activa y esta página se actualiza sola.</Notice>
            )}
          </div>
          <PaymentInstructions
            subscriptionId={id}
            userName={user.name}
            email={user.email}
            plan={{
              name: plan.name,
              priceCup: payment.currency === "CUP" ? payment.amount : plan.priceCup,
              priceUsd: payment.currency === "USD" ? payment.amount : plan.priceUsd,
            }}
            methods={settings.paymentMethods.filter((method) => method.enabled)}
            initialMethod={payment.method}
            whatsappNumber={settings.whatsappNumber}
            proofUrl={subscription.paymentProofUrl}
          />
          <div className="mt-12 border-t border-raya pt-6">
            <ConfirmAction action={cancelRequestAction} trigger="Cancelar solicitud" title="¿Cancelar la solicitud?" confirm="Sí, cancelarla" variant="danger">
              <input type="hidden" name="subscriptionId" value={id} />
              <p>Si ya pagaste, no la canceles: mándanos el comprobante primero.</p>
            </ConfirmAction>
          </div>
        </>
      ) : (
        <div className="mt-8 flex flex-col items-start gap-5 rounded-md bg-tablero p-5">
          {subscription.status === "active" && !expired && subscription.expiresAt ? (
            <>
              <p className="font-display text-xl font-bold text-cesped">Activa hasta el {formatDate(subscription.expiresAt)}</p>
              <ButtonLink href="/hoy">Ver los eventos</ButtonLink>
            </>
          ) : (
            <>
              <p className="text-lg">
                {subscription.status === "rejected"
                  ? `Motivo: ${subscription.notes ?? "no pudimos confirmar el pago."}`
                  : `Venció el ${subscription.expiresAt ? formatDate(subscription.expiresAt) : ""}.`}
              </p>
              <ButtonLink href="/suscripcion">Ver los planes</ButtonLink>
            </>
          )}
        </div>
      )}
    </Wrap>
  );
}
