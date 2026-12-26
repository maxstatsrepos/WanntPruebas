import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { addSportAction, deleteEventAction, setEventStatusAction, setStreamAction } from "@/actions/admin";
import { ActionForm, ConfirmAction, Field, SubmitButton } from "@/components/form";
import { StreamTester } from "@/components/stream-tester";
import { Badge, ButtonLink, Empty, Wrap } from "@/components/ui";
import { db } from "@/db";
import { events, sports } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { eventListFields, listSports, syncEventStatuses } from "@/lib/events";
import { formatDateTime, formatTime } from "@/lib/format";
import { EVENT_STATUS } from "@/lib/labels";
import type { EventStatus } from "@/types";

export default async function AdminEventsPage() {
  await requireAdmin();
  await syncEventStatuses();
  const [items, allSports] = await Promise.all([
    db
      .select({ ...eventListFields, streamUrl: events.streamUrl, sourceUrl: events.sourceUrl, endTime: events.endTime })
      .from(events)
      .innerJoin(sports, eq(sports.id, events.sportId))
      .orderBy(desc(events.startTime))
      .limit(200),
    listSports(),
  ]);
  return (
    <Wrap>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl">Eventos</h1>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/admin/eventos/nuevo" variant="secondary">Crear uno</ButtonLink>
          <ButtonLink href="/admin/eventos/jornada">Cargar la jornada</ButtonLink>
        </div>
      </div>
      {items.length === 0 ? (
        <div className="mt-6"><Empty>Todavía no has creado eventos.</Empty></div>
      ) : (
        <ul className="mt-6 divide-y divide-raya">
          {items.map((event) => (
            <li key={event.id} className="grid gap-3 py-4 lg:grid-cols-[1fr_auto] lg:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={EVENT_STATUS[event.status].tone}>{EVENT_STATUS[event.status].text}</Badge>
                  {event.isPremium && <Badge tone="gold">Premium</Badge>}
                  {!event.streamUrl && !event.sourceUrl && event.status !== "ended" && <Badge tone="bad">Falta el enlace</Badge>}
                </div>
                <Link href={`/eventos/${event.id}`} className="mt-2 block font-semibold hover:text-numero">{event.title}</Link>
                <p className="text-sm text-polvo">{event.sportName}, {formatDateTime(event.startTime)}{event.endTime && ` a ${formatTime(event.endTime)}`}</p>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                {event.status !== "live" && <SetStatus id={event.id} status="live" label="Poner en vivo" />}
                {event.status === "live" && <SetStatus id={event.id} status="ended" label="Finalizar" />}
                {(event.streamUrl || event.sourceUrl) && (
                  <StreamTester
                    url={event.streamUrl ?? ""}
                    sourceUrl={event.sourceUrl ?? undefined}
                    kind="event"
                    streamId={event.id}
                  />
                )}
                <ConfirmAction action={setStreamAction} trigger={event.streamUrl || event.sourceUrl ? "Cambiar enlace" : "Poner enlace"} title="Enlace de la señal" confirm="Guardar enlace">
                  <input type="hidden" name="id" value={event.id} />
                  <Field label="Enlace m3u8 o URL de origen" name="streamUrl" type="text" inputMode="url" placeholder="https://…/master.m3u8" required />
                </ConfirmAction>
                <ButtonLink href={`/admin/eventos/${event.id}`} variant="secondary" small>Editar</ButtonLink>
                <ConfirmAction action={deleteEventAction} trigger="Eliminar" title="¿Eliminar este evento?" confirm="Sí, eliminarlo" variant="danger">
                  <input type="hidden" name="id" value={event.id} />
                  <p>Se borra “{event.title}” y sale de las listas de los usuarios. No se puede deshacer.</p>
                </ConfirmAction>
              </div>
            </li>
          ))}
        </ul>
      )}
      <section className="mt-12 max-w-md">
        <h2 className="text-xl">Deportes</h2>
        <p className="mb-4 mt-2 text-polvo">{allSports.map((sport) => sport.name).join(", ")}</p>
        <ActionForm action={addSportAction} resetOnSuccess>
          <Field label="Agregar un deporte" name="name" maxLength={40} required />
          <SubmitButton variant="secondary" small className="self-start">Agregar</SubmitButton>
        </ActionForm>
      </section>
    </Wrap>
  );
}

function SetStatus({ id, status, label }: { id: string; status: EventStatus; label: string }) {
  return (
    <ActionForm action={setEventStatusAction} className="flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton small variant={status === "live" ? "primary" : "secondary"}>{label}</SubmitButton>
    </ActionForm>
  );
}
