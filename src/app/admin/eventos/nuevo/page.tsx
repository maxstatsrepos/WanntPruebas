import { EventForm } from "@/components/event-form";
import { Wrap } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { listSports } from "@/lib/events";

export default async function NewEventPage() {
  await requireAdmin();
  return (
    <Wrap className="!max-w-3xl">
      <h1 className="text-3xl">Nuevo evento</h1>
      <EventForm sports={await listSports()} />
    </Wrap>
  );
}
