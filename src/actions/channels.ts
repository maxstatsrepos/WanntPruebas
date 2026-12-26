"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, ensureStreamSchema } from "@/db";
import { channels, sports } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { formError } from "@/lib/form";
import { normalizeHttpsInput, resolveSource, splitStreamAndSource } from "@/lib/stream-resolver";
import type { FormState } from "@/types";

const httpsUrl = z.url({ protocol: /^https$/, error: "Pon una dirección https:// válida." });
const optionalHttps = z.preprocess(
  normalizeHttpsInput,
  z.union([z.literal(""), httpsUrl], { error: "Pon una dirección https:// válida." }),
);
const optionalThumb = z.preprocess(
  normalizeHttpsInput,
  z.union(
    [z.literal(""), httpsUrl, z.string().regex(/^\/(api\/archivos|images)\/[\w/.-]+$/i)],
    { error: "Sube una imagen o usa un enlace https://." },
  ),
);

const schema = z.object({
  id: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.uuid().optional()),
  name: z.string().trim().min(2, "Ponle un nombre al canal.").max(70, "El nombre es muy largo."),
  sportId: z.uuid("Elige un deporte."),
  description: z.string().trim().max(1000, "Escribe hasta 1 000 caracteres.").optional().default(""),
  streamUrl: optionalHttps.optional().default(""),
  sourceUrl: optionalHttps.optional().default(""),
  thumbnail: optionalThumb.optional().default(""),
  isPremium: z.literal("on").optional(),
  isActive: z.literal("on").optional(),
});

const refresh = () => {
  revalidatePath("/canales", "layout");
  revalidatePath("/admin/canales");
  revalidatePath("/admin/fuentes");
  revalidatePath("/admin");
};

export async function saveChannelAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);

  const { id, isPremium, isActive, thumbnail, streamUrl: rawStream, sourceUrl: rawSource, ...fields } = parsed.data;
  const { streamUrl, sourceUrl } = splitStreamAndSource(rawStream, rawSource);

  if (!streamUrl && !sourceUrl) {
    return {
      message: "Pon un enlace m3u8 o una URL de origen que lo genere.",
      errors: { streamUrl: "Indica un enlace m3u8 o llena la URL de origen abajo." },
    };
  }

  try {
    await ensureStreamSchema();
    const [sport] = await db.select({ id: sports.id }).from(sports).where(eq(sports.id, fields.sportId));
    if (!sport) return { message: "Elige un deporte de la lista." };

    let channelId = id;
    if (id) {
      const [existing] = await db.select().from(channels).where(eq(channels.id, id));
      if (!existing) return { message: "Este canal ya no existe. Actualiza la página." };
      const sourceChanged = (existing.sourceUrl ?? "") !== sourceUrl;
      await db
        .update(channels)
        .set({
          ...fields,
          streamUrl: streamUrl || (sourceUrl && !sourceChanged ? existing.streamUrl : null),
          sourceUrl: sourceUrl || null,
          ...(sourceUrl
            ? sourceChanged
              ? { lastResolvedAt: null, resolvedExpiresAt: null, resolveError: null }
              : {}
            : { lastResolvedAt: null, resolvedExpiresAt: null, resolveError: null }),
          thumbnail: thumbnail || null,
          isPremium: !!isPremium,
          isActive: !!isActive,
        })
        .where(eq(channels.id, id));
    } else {
      const [created] = await db
        .insert(channels)
        .values({
          ...fields,
          streamUrl: streamUrl || null,
          sourceUrl: sourceUrl || null,
          thumbnail: thumbnail || null,
          isPremium: !!isPremium,
          isActive: !!isActive,
        })
        .returning({ id: channels.id });
      channelId = created.id;
    }

    if (sourceUrl && channelId) {
      await resolveSource("channel", channelId);
    }
    refresh();
  } catch (error) {
    console.error("Error al guardar el canal:", error);
    return { message: "No se pudo guardar el canal en la base de datos. Inténtalo de nuevo." };
  }

  redirect("/admin/canales");
}

export async function removeChannelAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = z.uuid().safeParse(data.get("id"));
  if (!parsed.success) return { message: "Canal no válido." };
  try {
    await ensureStreamSchema();
    await db.delete(channels).where(eq(channels.id, parsed.data));
    refresh();
    return { ok: true };
  } catch (error) {
    console.error("Error al eliminar el canal:", error);
    return { message: "No se pudo eliminar el canal. Inténtalo de nuevo." };
  }
}
