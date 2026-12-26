import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";
import { toggleFavoriteAction } from "@/actions/account";
import { AutoRefresh } from "@/components/auto-refresh";
import { DataSaverToggle } from "@/components/data-saver-toggle";
import { EventGrid } from "@/components/event-card";
import { Thumb, thumbSource } from "@/components/thumb";
import { Badge, Button, ButtonLink, Wrap } from "@/components/ui";
import { VideoPlayer } from "@/components/video-player";
import { db } from "@/db";
import { favorites } from "@/db/schema";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { isDataSaver } from "@/lib/data-saver";
import { getEvent, isUuid, listEvents, syncEventStatuses } from "@/lib/events";
import { ensureFreshSource, refreshDueSources } from "@/lib/stream-resolver";
import { formatDay, formatTime } from "@/lib/format";
import { EVENT_STATUS } from "@/lib/labels";

type Props = { params: Promise<{ id: string }> };

const loadEvent = cache(async (id: string) => {
  await Promise.all([
    syncEventStatuses(),
    isUuid(id) ? ensureFreshSource("event", id) : Promise.resolve(),
    refreshDueSources(),
  ]);
  return getEvent(id);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!(await getCurrentUser())) return { title: "Iniciar sesión", robots: { index: false } };
  const event = await loadEvent((await params).id);
  if (!event) return { title: "Evento no encontrado" };
  const image = thumbSource(event.thumbnail, event.sportSlug);
  const description = event.description.slice(0, 160) || `${event.sportName} en WANNT by Agobe.`;
  return {
    title: event.title,
    robots: { index: false },
    description,
    openGraph: { title: event.title, description, images: image ? [image] : undefined },
  };
}

export default async function EventPage({ params }: Props) {
  const { id } = await params;
  const user = await requireUser(`/eventos/${id}`);
  const event = await loadEvent(id);
  if (!event) notFound();
  const [dataSaver, related, [favorite]] = await Promise.all([
    isDataSaver(),
    listEvents({ status: "live", limit: 4 }),
    db.select({ id: favorites.id }).from(favorites)
      .where(and(eq(favorites.userId, user.id), eq(favorites.eventId, event.id))),
  ]);
  const others = related.filter((item) => item.id !== event.id).slice(0, 3);
  const locked = event.isPremium && !user.canWatchPremium;
  const status = EVENT_STATUS[event.status];
  const late = event.status === "upcoming" && event.startTime < new Date();
  const thumb = <Thumb {...event} dataSaver={dataSaver} eager sizes="(min-width: 1024px) 960px, 100vw" />;

  // El enlace del stream solo viaja al navegador cuando la persona tiene acceso.
  let screen: ReactNode;
  if (locked) {
    screen = (
      <Overlay thumb={thumb}>
        <h2 className="text-2xl sm:text-3xl">Suscríbete para ver</h2>
        <p className="max-w-sm">Este evento es premium. Pagas por transferencia, Zelle o saldo y lo activamos por WhatsApp.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink href="/suscripcion">Ver los planes</ButtonLink>
        </div>
      </Overlay>
    );
  } else if (event.status === "upcoming") {
    screen = (
      <Overlay thumb={thumb}>
        <h2 className="text-2xl sm:text-3xl">
          {late ? "Está al empezar" : `Empieza ${formatDay(event.startTime).toLowerCase()} a las ${formatTime(event.startTime)}`}
        </h2>
        <p className="max-w-sm">Deja esta página abierta. Cuando arranque la señal, aparece aquí sola.</p>
      </Overlay>
    );
  } else if (!event.streamUrl) {
    screen = (
      <Overlay thumb={thumb}>
        <h2 className="text-2xl sm:text-3xl">{event.status === "ended" ? "Este evento ya terminó" : "Aún no hay señal"}</h2>
        <p className="max-w-sm">{event.status === "ended" ? "No quedó grabación disponible." : "Estamos conectando la transmisión."}</p>
      </Overlay>
    );
  } else {
    screen = (
      <VideoPlayer
        key={event.streamUrl}
        eventId={event.id}
        src={event.streamUrl}
        poster={dataSaver ? null : thumbSource(event.thumbnail, event.sportSlug)}
        title={event.title}
        dataSaver={dataSaver}
        ended={event.status === "ended"}
      />
    );
  }

  return (
    <Wrap className="!max-w-5xl">
      {event.status !== "ended" && <AutoRefresh seconds={45} />}
      {screen}
      <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <Badge tone={status.tone}>{status.text}</Badge>
            <Badge tone={event.isPremium ? "gold" : "ok"}>{event.isPremium ? "Premium" : "Gratis"}</Badge>
          </div>
          <h1 className="mt-3 text-2xl sm:text-3xl">{event.title}</h1>
          <p className="mt-2 text-polvo">
            {event.sportName}, {formatDay(event.startTime).toLowerCase()} a las {formatTime(event.startTime)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <form action={toggleFavoriteAction}>
            <input type="hidden" name="eventId" value={event.id} />
            <Button type="submit" variant="secondary" small aria-pressed={Boolean(favorite)}>
              {favorite ? "Quitar de mi lista" : "Guardar en mi lista"}
            </Button>
          </form>
          <DataSaverToggle on={dataSaver} />
        </div>
      </div>
      {event.description && (
        <p className="mt-6 max-w-prose whitespace-pre-line leading-relaxed">{event.description}</p>
      )}
      {others.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-5 text-2xl">También en vivo</h2>
          <EventGrid events={others} dataSaver={dataSaver} />
        </section>
      )}
    </Wrap>
  );
}

function Overlay({ thumb, children }: { thumb: ReactNode; children: ReactNode }) {
  return (
    <div className="relative grid overflow-hidden rounded-2xl bg-ranura sm:aspect-video">
      <div aria-hidden className="absolute inset-0 opacity-20 [&>*]:size-full">{thumb}</div>
      <div className="relative flex min-h-64 flex-col items-center justify-center gap-4 px-6 py-8 text-center">{children}</div>
    </div>
  );
}
