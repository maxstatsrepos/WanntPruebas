import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, or, type SQL } from "drizzle-orm";
import { db, ensureStreamSchema } from "@/db";
import { events, sports } from "@/db/schema";
import type { EventStatus } from "@/types";

export const eventListFields = {
  id: events.id,
  title: events.title,
  thumbnail: events.thumbnail,
  startTime: events.startTime,
  status: events.status,
  isPremium: events.isPremium,
  sportName: sports.name,
  sportSlug: sports.slug,
};

const SYNC_EVERY_MS = 15_000;
let lastSync = 0;

/**
 * Pone en vivo lo que ya empezó (si tiene enlace) y finaliza lo que llegó a su hora de fin.
 * Corre al abrir las páginas, así no hace falta un cron.
 */
export async function syncEventStatuses(force = false) {
  const now = new Date();
  if (!force && now.getTime() - lastSync < SYNC_EVERY_MS) return;
  lastSync = now.getTime();
  await ensureStreamSchema();
  await db
    .update(events)
    .set({ status: "ended" })
    .where(and(inArray(events.status, ["upcoming", "live"]), lte(events.endTime, now)));
  await db
    .update(events)
    .set({ status: "live" })
    .where(
      and(
        eq(events.status, "upcoming"),
        lte(events.startTime, now),
        or(isNotNull(events.streamUrl), isNotNull(events.sourceUrl)),
        or(isNull(events.endTime), gt(events.endTime, now)),
      ),
    );
}

export function listEvents(filter: { status: EventStatus; sport?: string; limit?: number }) {
  const where: SQL[] = [eq(events.status, filter.status)];
  if (filter.sport) where.push(eq(sports.slug, filter.sport));
  return db
    .select(eventListFields)
    .from(events)
    .innerJoin(sports, eq(sports.id, events.sportId))
    .where(and(...where))
    .orderBy(filter.status === "ended" ? desc(events.startTime) : asc(events.startTime))
    .limit(filter.limit ?? 24);
}

export const listSports = () => db.select().from(sports).orderBy(asc(sports.name));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export async function getEvent(id: string) {
  if (!isUuid(id)) return null;
  await ensureStreamSchema();
  const [event] = await db
    .select({
      ...eventListFields,
      sportId: events.sportId,
      description: events.description,
      streamUrl: events.streamUrl,
      sourceUrl: events.sourceUrl,
      endTime: events.endTime,
    })
    .from(events)
    .innerJoin(sports, eq(sports.id, events.sportId))
    .where(eq(events.id, id))
    .limit(1);
  return event ?? null;
}
