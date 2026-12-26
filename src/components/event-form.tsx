import { saveEventAction } from "@/actions/admin";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea } from "@/components/form";
import { StreamField } from "@/components/stream-field";
import { ThumbnailField } from "@/components/image-upload";
import { toHavanaInput } from "@/lib/format";
import type { getEvent } from "@/lib/events";

type Props = {
  sports: { id: string; name: string }[];
  event?: NonNullable<Awaited<ReturnType<typeof getEvent>>>;
};

export function EventForm({ sports, event }: Props) {
  return (
    <ActionForm action={saveEventAction} className="mt-6 flex flex-col gap-5">
      {event && <input type="hidden" name="id" value={event.id} />}
      <Field label="Título" name="title" defaultValue={event?.title} maxLength={140} required />
      <div className="grid gap-5 sm:grid-cols-2">
        <Select label="Deporte" name="sportId" defaultValue={event?.sportId} required>
          {sports.map((sport) => <option key={sport.id} value={sport.id}>{sport.name}</option>)}
        </Select>
        <Field label="Empieza (hora de Cuba)" name="startTime" type="datetime-local" defaultValue={event && toHavanaInput(event.startTime)} required />
        <Field label="Termina (opcional)" name="endTime" type="datetime-local" defaultValue={event?.endTime ? toHavanaInput(event.endTime) : ""} hint="A esa hora pasa solo a finalizado." />
        <Select label="Estado" name="status" defaultValue={event?.status ?? "upcoming"} hint="Un evento próximo sale en vivo solo a su hora.">
          <option value="upcoming">Próximo</option>
          <option value="live">En vivo</option>
          <option value="ended">Finalizado</option>
        </Select>
      </div>
      <StreamField defaultValue={event?.streamUrl ?? ""} />
      <ThumbnailField defaultValue={event?.thumbnail ?? ""} />
      <TextArea label="Descripción" name="description" defaultValue={event?.description} rows={5} maxLength={3000} />
      <Checkbox label="Premium: solo para suscriptores" name="isPremium" defaultChecked={event?.isPremium} />
      <SubmitButton pendingText="Guardando…" className="self-start">Guardar evento</SubmitButton>
    </ActionForm>
  );
}
