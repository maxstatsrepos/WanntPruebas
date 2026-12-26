import { desc, eq } from "drizzle-orm";
import { ArrowRight, Clock3, CreditCard } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { PlanGrid } from "@/components/plan-grid";
import { Badge, ButtonLink, Empty, Notice, Wrap } from "@/components/ui";
import { db } from "@/db";
import { payments, plans, subscriptions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/events";
import { formatDate, formatMoney } from "@/lib/format";
import { SUBSCRIPTION_STATUS } from "@/lib/labels";
import { listActivePlans } from "@/lib/plans";
import { getSettings } from "@/lib/settings";
import { expireOverdue } from "@/lib/subscriptions";
import { subscriptionCode } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Mi suscripción", robots: { index: false } };

export default async function MySubscription({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  const user = await requireUser(isUuid(plan) ? `/suscripcion?plan=${plan}` : "/suscripcion");
  await expireOverdue();
  const [offers, settings, requests] = await Promise.all([
    listActivePlans(),
    getSettings(),
    db.select({
      id: subscriptions.id,
      status: subscriptions.status,
      createdAt: subscriptions.createdAt,
      planName: plans.name,
      paymentStatus: payments.status,
      amount: payments.amount,
      currency: payments.currency,
    }).from(subscriptions)
      .innerJoin(plans, eq(plans.id, subscriptions.planId))
      .innerJoin(payments, eq(payments.subscriptionId, subscriptions.id))
      .where(eq(subscriptions.userId, user.id))
      .orderBy(desc(subscriptions.createdAt)).limit(50),
  ]);
  const pending = requests.find((row) => row.status === "pending");
  const verified = pending?.paymentStatus === "verified";
  const selected = offers.find((p) => p.id === plan);
  const methods = settings.paymentMethods.filter((method) => method.enabled).map((method) => method.label);
  const ordered = selected ? [selected, ...offers.filter((p) => p.id !== selected.id)] : offers;
  return (
    <Wrap className="max-w-6xl!">
      <h1 className="text-3xl sm:text-4xl">Mi suscripción</h1>
      <section className="mt-7 flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-raya bg-linear-to-r from-[#251a3f] to-tablero p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <span className="hidden size-12 shrink-0 place-items-center rounded-xl bg-white/10 text-numero sm:grid"><CreditCard aria-hidden /></span>
          <div>
            <h2 className="text-[1.25rem]">{user.isAdmin ? "Acceso de administrador" : user.premiumUntil ? "WANNT Premium" : "Plan gratis"}</h2>
            <p className="mt-2 text-sm text-[#cbc7d8]">{user.premiumUntil ? `Activa hasta el ${formatDate(user.premiumUntil)}.` : user.isAdmin ? "Puedes ver todos los eventos y canales." : "Acceso a los canales y eventos gratuitos."}</p>
          </div>
        </div>
        <ButtonLink href="/hoy" variant="secondary" small>Ver la jornada<ArrowRight size={16} aria-hidden /></ButtonLink>
      </section>
      {pending && (
        <div className="mt-5">
          <AutoRefresh />
          <Notice tone={verified ? "ok" : "gold"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-2 font-semibold"><Clock3 size={17} /> {verified ? "Pago verificado, pendiente de activación" : "Pendiente de verificación"} · {pending.planName}</span>
              <Link className="font-semibold underline underline-offset-4" href={`/suscripcion/${pending.id}`}>{verified ? "Ver solicitud" : "Ver los datos de pago"}</Link>
            </div>
          </Notice>
        </div>
      )}
      {!pending && <section id="planes" className="mt-10">
        <h2 className="mb-2 text-2xl">{user.premiumUntil ? "Renovar mi plan" : "Planes Premium"}</h2>
        <p className="mb-5 max-w-3xl text-[.94rem] leading-relaxed text-polvo">
          {user.premiumUntil ? "Si renuevas ahora, tus días se suman al final de la suscripción. " : null}
          {methods.length ? `Elige tu plan y paga por ${new Intl.ListFormat("es", { type: "disjunction" }).format(methods)}. Envía la captura por WhatsApp o súbela aquí. Activamos tu acceso cuando revisemos el pago.` : "Por ahora no hay vías de pago activas."}
        </p>
        {offers.length ? <PlanGrid plans={ordered} member selected={selected?.id} /> : <Empty>No hay planes a la venta en este momento.</Empty>}
      </section>}
      {requests.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-2xl">Historial de solicitudes</h2>
          <ul className="divide-y divide-raya rounded-2xl border border-raya bg-tablero/70 px-5">
            {requests.map((row) => {
              const status = row.status === "pending" && row.paymentStatus === "verified" ? { text: "Pago verificado", tone: "ok" as const } : SUBSCRIPTION_STATUS[row.status];
              return (
                <li key={row.id}>
                  <Link href={`/suscripcion/${row.id}`} className="flex flex-wrap items-center justify-between gap-3 py-4 hover:text-numero">
                    <div>
                      <p className="font-semibold">{row.planName} · {formatMoney(row.amount, row.currency)}</p>
                      <p className="mt-1 text-sm text-polvo">{subscriptionCode(row.id)} · {formatDate(row.createdAt)}</p>
                    </div>
                    <Badge tone={status.tone}>{status.text}</Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Wrap>
  );
}
