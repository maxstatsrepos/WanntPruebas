import { and, desc, eq } from "drizzle-orm";
import { ArrowRight, Bookmark, History, KeyRound, LogOut, UserRound } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { changePasswordAction, logoutAction, updateProfileAction } from "@/actions/account";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { Badge, Button, Empty, Notice, Wrap } from "@/components/ui";
import { db } from "@/db";
import { events, favorites, payments, sports, subscriptions, watchHistory } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { eventListFields } from "@/lib/events";
import { formatDate, formatDay } from "@/lib/format";
import { ROLE } from "@/lib/labels";
import type { EventListItem } from "@/types";

export const metadata: Metadata = { title: "Mi cuenta", robots: { index: false } };

export default async function ProfilePage() {
  const user = await requireUser("/perfil");
  const changed = (await cookies()).get("wannt-cambio")?.value === user.id;
  const [[pending], saved, watched] = await Promise.all([
    db.select({ id: subscriptions.id, paymentStatus: payments.status }).from(subscriptions)
      .innerJoin(payments, eq(payments.subscriptionId, subscriptions.id))
      .where(and(eq(subscriptions.userId, user.id), eq(subscriptions.status, "pending"))).limit(1),
    db.select(eventListFields).from(favorites)
      .innerJoin(events, eq(events.id, favorites.eventId))
      .innerJoin(sports, eq(sports.id, events.sportId))
      .where(eq(favorites.userId, user.id)).orderBy(desc(events.startTime)),
    db.select(eventListFields).from(watchHistory)
      .innerJoin(events, eq(events.id, watchHistory.eventId))
      .innerJoin(sports, eq(sports.id, events.sportId))
      .where(eq(watchHistory.userId, user.id)).orderBy(desc(watchHistory.watchedAt)).limit(12),
  ]);
  const panel = "min-w-0 rounded-2xl border border-raya bg-tablero p-5 sm:p-6";
  return (
    <Wrap className="max-w-6xl!">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl sm:text-4xl">Mi cuenta</h1>
        <form action={logoutAction}><Button type="submit" variant="secondary" small><LogOut size={16} aria-hidden />Cerrar sesión</Button></form>
      </header>
      {changed && <div className="mt-5" role="status"><Notice tone="ok">Contraseña cambiada. Cerramos tu sesión en los demás equipos.</Notice></div>}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-white/10 bg-linear-to-r from-[#261b40] to-tablero p-5 sm:p-7">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl wrap-anywhere">{user.name}</h2>
            <Badge tone={ROLE[user.role].tone}>{ROLE[user.role].text}</Badge>
          </div>
          <p className="mt-1.5 text-sm wrap-anywhere text-[#dfd9ee]">{user.email}</p>
          <p className="mt-2 text-[.82rem] text-polvo">Miembro desde el {formatDate(user.createdAt)}</p>
        </div>
        <div>
          <p className="text-[.93rem] font-[580]">
            {user.premiumUntil ? `Activa hasta el ${formatDate(user.premiumUntil)}` : user.isAdmin ? "Acceso completo" : "Plan gratis"}
          </p>
          {pending && <p className="mt-1 text-sm text-oro">{pending.paymentStatus === "verified" ? "Pago verificado" : "Pendiente de verificación"}</p>}
          <Link href={pending ? `/suscripcion/${pending.id}` : "/suscripcion"} className="mt-1.5 inline-flex items-center gap-2 py-1 text-sm font-semibold text-numero hover:text-white">
            {pending ? "Ver solicitud" : "Mi suscripción"}<ArrowRight size={16} />
          </Link>
        </div>
      </div>
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <section className={panel}>
          <h2 className="mb-6 flex items-center gap-2.5 text-xl"><UserRound size={20} className="text-numero" />Datos personales</h2>
          <ActionForm action={updateProfileAction}>
            <Field label="Nombre" name="name" defaultValue={user.name} autoComplete="name" maxLength={80} required />
            <Field label="WhatsApp" name="whatsapp" type="tel" defaultValue={user.whatsappNumber ?? ""} placeholder="+53" autoComplete="tel" hint="Opcional. Nos ayuda a localizar tu pago." />
            <SubmitButton variant="secondary" className="mt-1">Guardar datos</SubmitButton>
          </ActionForm>
        </section>
        <section className={panel}>
          <h2 className="mb-6 flex items-center gap-2.5 text-xl"><KeyRound size={20} className="text-numero" />Seguridad</h2>
          <ActionForm action={changePasswordAction} resetOnSuccess>
            <input type="hidden" autoComplete="username" value={user.email} />
            <Field label="Contraseña actual" name="current" type="password" autoComplete="current-password" required />
            <Field label="Contraseña nueva" name="password" type="password" autoComplete="new-password" minLength={8} hint="8 caracteres o más." required />
            <SubmitButton variant="secondary" className="mt-1">Cambiar contraseña</SubmitButton>
          </ActionForm>
        </section>
      </div>
      <div className="mt-10 grid items-start gap-8 md:grid-cols-2">
        <section className="min-w-0"><h2 className="mb-4 flex items-center gap-2.5 text-xl"><Bookmark className="text-numero" size={20} />Mi lista</h2><EventLinks events={saved} empty="Guarda un evento y lo tendrás aquí a mano." /></section>
        <section className="min-w-0"><h2 className="mb-4 flex items-center gap-2.5 text-xl"><History className="text-numero" size={20} />Lo último que viste</h2><EventLinks events={watched} empty="Aquí aparecerán los eventos que vayas viendo." /></section>
      </div>
    </Wrap>
  );
}

function EventLinks({ events, empty }: { events: EventListItem[]; empty: string }) {
  if (!events.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-raya">
      {events.map((event) => (
        <li key={event.id}>
          <Link prefetch={false} href={`/eventos/${event.id}`} className="block py-3 wrap-anywhere hover:text-numero">
            <span className="font-semibold">{event.title}</span>
            <span className="mt-1 block text-sm text-polvo">{event.sportName} · {formatDay(event.startTime)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
