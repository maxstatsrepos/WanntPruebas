"use server";

import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, ensureStreamSchema } from "@/db";
import { eventStatusEnum, events, payments, plans, sports, subscriptions, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { syncEventStatuses } from "@/lib/events";
import { formError } from "@/lib/form";
import { normalizeHttpsInput, resolveSource, splitStreamAndSource } from "@/lib/stream-resolver";
import { fromHavanaInput } from "@/lib/format";
import { DEFAULT_METHODS, saveSetting } from "@/lib/settings";
import { approveSubscription, rejectSubscription, revokeSubscription } from "@/lib/subscriptions";
import { isValidWhatsapp, normalizeWhatsapp } from "@/lib/whatsapp";
import type { FormState } from "@/types";

const idSchema = z.uuid();
const STALE: FormState = { message: "Esto ya cambió. Recarga la página para ver cómo está." };
const refresh = () => revalidatePath("/", "layout");

// ─── Suscripciones ────────────────────────────────────────────────────────

export async function approveAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = idSchema.safeParse(data.get("id"));
  if (!id.success) return STALE;
  const notes = String(data.get("notes") ?? "").trim().slice(0, 500) || null;
  if (!(await approveSubscription(id.data, admin.id, notes))) return STALE;
  refresh();
  return { ok: true, message: "Suscripción activada." };
}

export async function rejectAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = z
    .object({ id: idSchema, notes: z.string().trim().min(3, "Dile al usuario por qué.").max(500) })
    .safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);
  const done = await rejectSubscription(parsed.data.id, {
    adminId: admin.id,
    notes: parsed.data.notes,
  });
  if (!done) return STALE;
  refresh();
  return { ok: true, message: "Solicitud rechazada." };
}

export async function revokeAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = idSchema.safeParse(data.get("id"));
  if (!id.success) return STALE;
  if (!(await revokeSubscription(id.data, admin.id, "Dada de baja por el administrador."))) return STALE;
  refresh();
  return { ok: true, message: "Suscripción dada de baja." };
}

// ─── Pagos ────────────────────────────────────────────────────────────────

export async function reviewPaymentAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = z
    .object({ id: idSchema, status: z.enum(["verified", "rejected"]) })
    .safeParse(Object.fromEntries(data));
  if (!parsed.success) return STALE;
  const { id, status } = parsed.data;
  const updated = await db.transaction(async (tx) => {
    const [request] = await tx.select({ status: subscriptions.status }).from(subscriptions)
      .innerJoin(payments, eq(subscriptions.id, payments.subscriptionId))
      .where(eq(payments.id, id)).for("update", { of: subscriptions });
    if (request?.status !== "pending") return false;
    await tx.update(payments).set({ status, verifiedAt: status === "verified" ? new Date() : null })
      .where(eq(payments.id, id));
    return true;
  });
  if (!updated) return STALE;
  refresh();
  return { ok: true, message: status === "verified" ? "Pago verificado." : "Pago rechazado." };
}

// ─── Eventos ──────────────────────────────────────────────────────────────

const httpsUrl = z.url({ protocol: /^https$/, error: "Pon un enlace completo que empiece con https://" });
const optionalHttpsUrl = z.preprocess(
  normalizeHttpsInput,
  z.union([z.literal(""), httpsUrl], { error: "Pon un enlace completo que empiece con https://" }),
);

const eventSchema = z
  .object({
    title: z.string().trim().min(3, "Ponle un título.").max(140, "El título es muy largo."),
    description: z.string().trim().max(3000, "La descripción es muy larga.").optional().default(""),
    sportId: z.uuid("Elige un deporte."),
    streamUrl: optionalHttpsUrl.optional().default(""),
    sourceUrl: optionalHttpsUrl.optional().default(""),
    thumbnail: z.preprocess(
      normalizeHttpsInput,
      z.union([z.literal(""), z.string().regex(/^\/(api\/archivos|images)\/[\w/.-]+$/), httpsUrl], {
        error: "Pon un enlace https:// o sube una imagen.",
      }),
    ).optional().default(""),
    startTime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Elige la fecha y la hora."),
    endTime: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)], { error: "Revisa la fecha y la hora." }).optional().default(""),
    status: z.enum(eventStatusEnum.enumValues),
    isPremium: z.literal("on").optional(),
  })
  .refine((event) => event.status !== "live" || event.streamUrl !== "" || event.sourceUrl !== "", {
    path: ["streamUrl"],
    message: "Para ponerlo en vivo hace falta el enlace del stream o una URL de origen.",
  });

export async function saveEventAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = eventSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);
  const input = parsed.data;
  const startTime = fromHavanaInput(input.startTime);
  if (Number.isNaN(startTime.getTime())) {
    return { message: "Revisa los campos marcados.", errors: { startTime: "Esa fecha no existe." } };
  }
  const endTime = input.endTime ? fromHavanaInput(input.endTime) : null;
  if (endTime && !(endTime > startTime)) {
    return { message: "Revisa los campos marcados.", errors: { endTime: "Tiene que ser después del inicio." } };
  }
  if (endTime && input.status === "live" && endTime <= new Date()) {
    return { message: "Revisa los campos marcados.", errors: { endTime: "Esa hora ya pasó. Cámbiala o déjala vacía." } };
  }
  const { streamUrl, sourceUrl } = splitStreamAndSource(input.streamUrl, input.sourceUrl);
  const values = {
    ...input,
    endTime,
    streamUrl: streamUrl || null,
    sourceUrl: sourceUrl || null,
    thumbnail: input.thumbnail || null,
    startTime,
    isPremium: input.isPremium === "on",
  };
  const id = data.get("id");
  try {
    await ensureStreamSchema();
    let eventId: string | null = null;
    if (id) {
      const parsedId = idSchema.safeParse(id);
      if (!parsedId.success) return STALE;
      const [existing] = await db.select().from(events).where(eq(events.id, parsedId.data));
      if (!existing) return STALE;
      const sourceChanged = (existing.sourceUrl ?? "") !== sourceUrl;
      await db
        .update(events)
        .set({
          ...values,
          streamUrl: streamUrl || (sourceUrl && !sourceChanged ? existing.streamUrl : null),
          ...(sourceUrl
            ? sourceChanged
              ? { lastResolvedAt: null, resolvedExpiresAt: null, resolveError: null }
              : {}
            : { lastResolvedAt: null, resolvedExpiresAt: null, resolveError: null }),
        })
        .where(eq(events.id, parsedId.data));
      eventId = existing.id;
    } else {
      const [created] = await db.insert(events).values(values).returning({ id: events.id });
      eventId = created.id;
    }
    if (sourceUrl && eventId) await resolveSource("event", eventId);
    await syncEventStatuses(true);
    refresh();
  } catch (error) {
    console.error("Error al guardar el evento:", error);
    return { message: "No se pudo guardar el evento. Inténtalo de nuevo." };
  }
  redirect("/admin/eventos");
}

export async function setEventStatusAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = z
    .object({ id: idSchema, status: z.enum(eventStatusEnum.enumValues) })
    .safeParse(Object.fromEntries(data));
  if (!parsed.success) return STALE;
  const { id, status } = parsed.data;
  await ensureStreamSchema();
  const [event] = await db.select({ streamUrl: events.streamUrl, sourceUrl: events.sourceUrl, endTime: events.endTime }).from(events).where(eq(events.id, id));
  if (!event) return STALE;
  if (status === "live" && !event.streamUrl && !event.sourceUrl) {
    return { message: "Primero edita el evento y ponle el enlace del stream o una URL de origen." };
  }
  // Si se reabre un evento cuya hora de fin ya pasó, se quita para que no se cierre solo otra vez.
  const reopened = status === "live" && event.endTime !== null && event.endTime <= new Date();
  await db
    .update(events)
    .set(reopened ? { status, endTime: null } : { status })
    .where(eq(events.id, id));
  refresh();
  return { ok: true };
}

/** Cambia solo el enlace: para cuando se cae una señal en medio del juego. */
export async function setStreamAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = z.object({ id: idSchema, streamUrl: z.preprocess(normalizeHttpsInput, httpsUrl) }).safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);
  await ensureStreamSchema();
  const { streamUrl, sourceUrl } = splitStreamAndSource(parsed.data.streamUrl, "");
  const updated = await db
    .update(events)
    .set(
      sourceUrl
        ? { sourceUrl, lastResolvedAt: null, resolvedExpiresAt: null, resolveError: null }
        : { streamUrl, sourceUrl: null, lastResolvedAt: null, resolvedExpiresAt: null, resolveError: null },
    )
    .where(eq(events.id, parsed.data.id))
    .returning({ id: events.id });
  if (updated.length === 0) return STALE;
  if (sourceUrl) await resolveSource("event", parsed.data.id);
  await syncEventStatuses(true);
  refresh();
  return { ok: true, message: "Enlace cambiado. A quien esté viendo le llega en menos de un minuto; tiene que tocar “Ver transmisión” otra vez." };
}

const lineupSchema = z
  .array(
    z.object({
      title: z.string().trim().min(3, "ponle un título").max(140, "el título es muy largo"),
      sportId: z.uuid("elige un deporte"),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "ponle la hora"),
      streamUrl: optionalHttpsUrl,
      isPremium: z.boolean(),
    }),
  )
  .min(1)
  .max(100);

export async function saveLineupAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const date = z.iso.date().safeParse(data.get("date"));
  if (!date.success) return { message: "Revisa los campos marcados.", errors: { date: "Elige el día." } };
  const hours = z.coerce.number().int().min(0).max(24).catch(4).parse(data.get("hours"));

  let raw: unknown;
  try {
    raw = JSON.parse(String(data.get("rows")));
  } catch {
    return { message: "No se pudo leer la lista. Recarga la página." };
  }
  const parsed = lineupSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return typeof issue.path[0] === "number"
      ? { message: `Evento ${issue.path[0] + 1}: ${issue.message}.` }
      : { message: "Puedes publicar entre 1 y 100 eventos a la vez." };
  }
  try {
    await ensureStreamSchema();
    const inserted = await db
      .insert(events)
      .values(
        parsed.data.map(({ time, streamUrl: rawUrl, ...event }) => {
          const startTime = fromHavanaInput(`${date.data}T${time}`);
          const { streamUrl, sourceUrl } = splitStreamAndSource(rawUrl, "");
          return {
            ...event,
            streamUrl: streamUrl || null,
            sourceUrl: sourceUrl || null,
            startTime,
            endTime: hours > 0 ? new Date(startTime.getTime() + hours * 3_600_000) : null,
          };
        }),
      )
      .returning({ id: events.id, sourceUrl: events.sourceUrl });
    for (const row of inserted) {
      if (row.sourceUrl) await resolveSource("event", row.id);
    }
    await syncEventStatuses(true);
    refresh();
  } catch (error) {
    console.error("Error al publicar la jornada:", error);
    return { message: "No se pudo publicar la jornada. Inténtalo de nuevo." };
  }
  redirect("/admin/eventos");
}

export async function deleteEventAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const id = idSchema.safeParse(data.get("id"));
  if (!id.success) return STALE;
  await db.delete(events).where(eq(events.id, id.data));
  refresh();
  return { ok: true };
}

export async function addSportAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = z
    .object({ name: z.string().trim().min(2, "Escribe el nombre del deporte.").max(40) })
    .safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);
  const slug = parsed.data.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug) return { message: "Revisa los campos marcados.", errors: { name: "Usa letras o números." } };
  const added = await db
    .insert(sports)
    .values({ name: parsed.data.name, slug })
    .onConflictDoNothing()
    .returning({ id: sports.id });
  if (added.length === 0) {
    return { message: "Revisa los campos marcados.", errors: { name: "Ese deporte ya existe." } };
  }
  refresh();
  return { ok: true, message: "Deporte agregado." };
}

// ─── Planes ───────────────────────────────────────────────────────────────

const price = z.coerce.number("Pon un número.").positive("Tiene que ser mayor que cero.").max(9_999_999, "Es demasiado.");
const planSchema = z.object({
  name: z.string().trim().min(2, "Ponle un nombre.").max(60),
  priceCup: price,
  priceUsd: price,
  durationDays: z.coerce.number("Pon un número.").int("Sin decimales.").min(1, "Mínimo 1 día.").max(3650, "Es demasiado."),
  description: z.string().trim().max(300, "Máximo 300 letras."),
  isActive: z.literal("on").optional(),
});

export async function savePlanAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = planSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return formError(parsed.error);
  const values = { ...parsed.data, isActive: parsed.data.isActive === "on" };
  const id = data.get("id");
  if (id) {
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) return STALE;
    await db.update(plans).set(values).where(eq(plans.id, parsedId.data));
  } else {
    await db.insert(plans).values(values);
  }
  refresh();
  return { ok: true, message: id ? "Plan guardado." : "Plan creado." };
}

// ─── Configuración ────────────────────────────────────────────────────────

export async function saveSettingsAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const errors: Record<string, string> = {};
  const whatsapp = normalizeWhatsapp(String(data.get("whatsapp") ?? ""));
  if (whatsapp && !isValidWhatsapp(whatsapp)) {
    errors.whatsapp = "Revisa el número. Ejemplo: 53 5xxx xxxx.";
  }
  const methods = DEFAULT_METHODS.map((base) => {
    const read = (field: string) => String(data.get(`${base.method}.${field}`) ?? "").trim();
    const config = {
      method: base.method,
      label: read("label").slice(0, 60) || base.label,
      currency: read("currency") === "USD" ? ("USD" as const) : ("CUP" as const),
      details: read("details").slice(0, 1000),
      enabled: read("enabled") === "on",
    };
    if (config.enabled && !config.details) {
      errors[`${base.method}.details`] = "Pon los datos de pago o desactiva esta vía.";
    }
    return config;
  });
  if (Object.keys(errors).length > 0) return { message: "Revisa los campos marcados.", errors };
  await saveSetting("whatsapp", { number: whatsapp });
  await saveSetting("payment_methods", methods);
  refresh();
  return { ok: true, message: "Configuración guardada." };
}

// ─── Usuarios ─────────────────────────────────────────────────────────────

export async function resetPasswordAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const id = idSchema.safeParse(data.get("id"));
  if (!id.success) return STALE;
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const temporary = Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join("");
  const updated = await db
    .update(users)
    .set({
      passwordHash: await bcrypt.hash(temporary, 10),
      sessionVersion: sql`${users.sessionVersion} + 1`,
    })
    // Las cuentas de administrador cambian su clave desde el perfil.
    .where(and(eq(users.id, id.data), sql`${users.role} <> 'admin'`))
    .returning({ id: users.id });
  if (updated.length === 0) return STALE;
  return { ok: true, message: `Contraseña temporal: ${temporary}. Mándasela por WhatsApp, no se vuelve a mostrar.` };
}
