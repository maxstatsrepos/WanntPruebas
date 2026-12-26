import { and, asc, eq } from "drizzle-orm";
import { db, ensureStreamSchema } from "@/db";
import { channels, sports } from "@/db/schema";
import { isUuid } from "@/lib/events";

// Se conservan las imágenes del administrador; en su ausencia hay un póster de canal.
const covers = new Map([
  ["beisbol", "/images/wannt/canal-baseball.webp"],
  ["futbol", "/images/wannt/canal-futbol.webp"],
  ["boxeo", "/images/wannt/boxeo.webp"],
  ["baloncesto", "/images/wannt/baloncesto.webp"],
]);
function withCover<T extends { thumbnail: string | null; sportSlug: string }>(channel: T) {
  return { ...channel, thumbnail: channel.thumbnail || covers.get(channel.sportSlug) || null };
}

// La guía nunca necesita la URL de reproducción.
const listing = {
  id: channels.id,
  name: channels.name,
  sportName: sports.name,
  sportSlug: sports.slug,
  thumbnail: channels.thumbnail,
  isPremium: channels.isPremium,
};

export async function listChannels() {
  await ensureStreamSchema();
  const rows = await db.select(listing).from(channels)
    .innerJoin(sports, eq(sports.id, channels.sportId))
    .where(eq(channels.isActive, true)).orderBy(asc(channels.name));
  return rows.map(withCover);
}

export type ListedChannel = Awaited<ReturnType<typeof listChannels>>[number];

export async function getChannel(id: string) {
  if (!isUuid(id)) return null;
  await ensureStreamSchema();
  const [signal] = await db.select({
    ...listing,
    streamUrl: channels.streamUrl,
    sourceUrl: channels.sourceUrl,
    description: channels.description,
  })
    .from(channels).innerJoin(sports, eq(sports.id, channels.sportId))
    .where(and(eq(channels.id, id), eq(channels.isActive, true)));
  return signal ? withCover(signal) : null;
}
