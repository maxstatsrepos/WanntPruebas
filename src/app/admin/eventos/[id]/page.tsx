import { notFound } from "next/navigation";
import { EventForm } from "@/components/event-form";
import { Wrap } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getEvent, listSports } from "@/lib/events";

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const [event, sports] = await Promise.all([getEvent((await params).id), listSports()]);
  if (!event) notFound();
  return (
    <Wrap className="!max-w-3xl">
      <h1 className="text-3xl">Editar evento</h1>
      <EventForm sports={sports} event={event} />
    </Wrap>
  );
}
