"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { channels, sports } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { formError } from "@/lib/form";
import { resolveSource } from "@/lib/stream-resolver";
import type { FormState } from "@/types";

const https = z.string().trim().max(4096).pipe(z.url({ protocol: /^https$/, error: "Pon la dirección https:// completa de la señal." }));
const schema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Ponle un nombre al canal.").max(70),
  sportId: z.uuid("Elige un deporte."),
  description: z.string().trim().max(1000, "Escribe hasta 1 000 caracteres."),
  streamUrl: z.union([z.literal(""), https]),
  sourceUrl: z.union([z.literal(""), https], { error: "La URL de origen debe empezar con https://." }),
  thumbnail: z.union([z.literal(""), https, z.string().regex(/^\/api\/archivos\/[0-9a-f-]{36}$/i)], { error: "Sube una imagen o usa un enlace https://." }),
  isPremium: z.literal("on").optional(),
  isActive: z.literal("on").optional(),
});

const refresh = () => {
  revalidatePath("/canales", "layout");
  revalidatePath("/admin/canales");
  revalidatePath("/admin");
};

export async function saveChannelAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);
  const { id, isPremium, isActive, thumbnail, ...fields } = parsed.data;
  const [sport] = await db.select({ id: sports.id }).from(sports).where(eq(sports.id, fields.sportId));
  if (!sport) return { message: "Elige un deporte de la lista." };
  if (!fields.streamUrl && !fields.sourceUrl) {
    return { message: "Pon un enlace m3u8 o una URL de origen que lo genere." };
  }
  const row = {
    ...fields,
    streamUrl: fields.streamUrl || null,
    sourceUrl: fields.sourceUrl || null,
    thumbnail: thumbnail || null,
    isPremium: !!isPremium,
    isActive: !!isActive,
  };
  let channelId = id;
  if (id) {
    const [updated] = await db.update(channels).set(row).where(eq(channels.id, id)).returning({ id: channels.id });
    if (!updated) return { message: "Este canal ya no existe. Actualiza la página." };
  } else {
    const [created] = await db.insert(channels).values(row).returning({ id: channels.id });
    channelId = created.id;
  }
  // Con URL de origen, la primera resolución ya rellena el enlace vigente.
  if (fields.sourceUrl && channelId) await resolveSource("channel", channelId);
  refresh();
  redirect("/admin/canales");
}

export async function removeChannelAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = z.uuid().safeParse(data.get("id"));
  if (!parsed.success) return { message: "Canal no válido." };
  await db.delete(channels).where(eq(channels.id, parsed.data));
  refresh();
  return { ok: true };
}
