import { and, count, countDistinct, eq, gt } from "drizzle-orm";
import { CalendarDays, Clock3, CreditCard, ListPlus, Radio, Tv, UsersRound } from "lucide-react";
import Link from "next/link";
import { AdminSubscriptionList } from "@/components/admin-subscriptions";
import { AutoRefresh } from "@/components/auto-refresh";
import { ButtonLink, Empty, Notice, Wrap } from "@/components/ui";
import { db } from "@/db";
import { channels, events, subscriptions, users } from "@/db/schema";
import { countPending, listSubscriptions } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { syncEventStatuses } from "@/lib/events";
import { getSettings } from "@/lib/settings";
import { expireOverdue } from "@/lib/subscriptions";

export default async function AdminPage() {
  await requireAdmin();
  await Promise.all([expireOverdue(), syncEventStatuses()]);
  const [[allUsers], [active], pending, [allEvents], [live], [available], queue, settings] = await Promise.all([
    db.select({ total: count() }).from(users),
    db.select({ total: countDistinct(subscriptions.userId) }).from(subscriptions)
      .where(and(eq(subscriptions.status, "active"), gt(subscriptions.expiresAt, new Date()))),
    countPending(),
    db.select({ total: count() }).from(events),
    db.select({ total: count() }).from(events).where(eq(events.status, "live")),
    db.select({ total: count() }).from(channels).where(eq(channels.isActive, true)),
    listSubscriptions({ status: "pending", limit: 5 }),
    getSettings(),
  ]);
  const stats = [
    ["Por verificar", pending, Clock3, "/admin/suscripciones"],
    ["Suscriptores activos", active.total, CreditCard, "/admin/suscripciones?estado=active"],
    ["Usuarios", allUsers.total, UsersRound, "/admin/usuarios"],
    ["Eventos", allEvents.total, CalendarDays, "/admin/eventos"],
    ["Eventos en vivo", live.total, Radio, "/admin/eventos"],
    ["Canales publicados", available.total, Tv, "/admin/canales"],
  ] as const;
  const missing = [
    !settings.whatsappNumber && "tu número de WhatsApp",
    !settings.paymentMethods.some((method) => method.enabled) && "al menos una vía de pago",
  ].filter(Boolean);

  return (
    <Wrap>
      <AutoRefresh />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl sm:text-4xl">Administración</h1>
        <div className="flex flex-wrap gap-2">
          <ButtonLink small variant="secondary" href="/admin/canales/nuevo"><Tv size={17} aria-hidden />Crear canal</ButtonLink>
          <ButtonLink small href="/admin/eventos/jornada"><ListPlus size={18} aria-hidden />Cargar la jornada</ButtonLink>
        </div>
      </div>
      {missing.length > 0 && (
        <div className="mt-6">
          <Notice>Para cobrar te falta poner {missing.join(" y ")}.{" "}
            <Link href="/admin/configuracion" className="font-bold underline underline-offset-4">Ir a configuración</Link>
          </Notice>
        </div>
      )}
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 sm:gap-4">
        {stats.map(([label, value, Icon, href]) => (
          <Link href={href} prefetch={false} key={label} className="flex flex-col gap-2 rounded-2xl border border-raya bg-tablero p-4 hover:border-acento sm:p-6">
            <div className="flex items-center justify-between gap-1">
              <span className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{value}</span>
              <Icon className="text-numero" size={22} aria-hidden />
            </div>
            <span className="text-sm text-polvo">{label}</span>
          </Link>
        ))}
      </div>
      <div className="mt-10 mb-4 flex items-end justify-between gap-4">
        <h2 className="text-2xl">Por verificar</h2>
        {pending > queue.length && <Link href="/admin/suscripciones" className="font-semibold text-numero hover:underline">Ver las {pending}</Link>}
      </div>
      {queue.length > 0 ? <AdminSubscriptionList items={queue} /> : <Empty>Estás al día. No hay solicitudes esperando.</Empty>}
    </Wrap>
  );
}
