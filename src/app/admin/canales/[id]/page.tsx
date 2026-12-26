import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { saveChannelAction } from "@/actions/channels";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea } from "@/components/form";
import { ThumbnailField } from "@/components/image-upload";
import { StreamField } from "@/components/stream-field";
import { ButtonLink, Wrap } from "@/components/ui";
import { db, ensureStreamSchema } from "@/db";
import { channels } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { isUuid, listSports } from "@/lib/events";

export default async function EditChannelPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const create = id === "nuevo";
  if (!create && !isUuid(id)) notFound();
  if (!create) await ensureStreamSchema();
  const [channel] = create ? [] : await db.select().from(channels).where(eq(channels.id, id));
  if (!create && !channel) notFound();
  const sports = await listSports();

  return (
    <Wrap className="max-w-3xl!">
      <h1 className="mb-7 text-3xl">{create ? "Nuevo canal" : "Editar canal"}</h1>
      <ActionForm action={saveChannelAction} className="flex flex-col gap-5">
        {channel && <input type="hidden" name="id" value={id} />}
        <div className="grid gap-5 sm:grid-cols-[1.6fr_1fr]">
          <Field name="name" label="Nombre del canal" maxLength={70} defaultValue={channel?.name} required />
          <Select label="Deporte" name="sportId" defaultValue={channel?.sportId} required>
            {sports.map((sport) => <option value={sport.id} key={sport.id}>{sport.name}</option>)}
          </Select>
        </div>
        <StreamField defaultValue={channel?.streamUrl ?? ""} required sourceDefault={channel?.sourceUrl ?? ""} />
        <ThumbnailField defaultValue={channel?.thumbnail ?? ""} />
        <TextArea name="description" label="Descripción (opcional)" defaultValue={channel?.description ?? ""} maxLength={1000} />
        <div className="flex flex-col gap-x-10 sm:flex-row">
          <Checkbox name="isActive" label="Publicado" defaultChecked={channel?.isActive ?? true} />
          <Checkbox name="isPremium" label="Solo para suscriptores" defaultChecked={channel?.isPremium} />
        </div>
        <div className="flex flex-wrap gap-3">
          <SubmitButton pendingText="Guardando…">Guardar canal</SubmitButton>
          <ButtonLink href="/admin/canales" variant="secondary">Cancelar</ButtonLink>
        </div>
      </ActionForm>
    </Wrap>
  );
}
