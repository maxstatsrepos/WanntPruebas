import { and, asc, eq, gte, lt, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { events, sports } from "@/db/schema";
import { eventListFields } from "@/lib/events";
import { fromHavanaInput, toHavanaInput } from "@/lib/format";

const weekday = new Intl.DateTimeFormat("es-CU", { timeZone: "America/Havana", weekday: "short" });
const longDate = new Intl.DateTimeFormat("es-CU", { timeZone: "America/Havana", weekday: "long", day: "numeric", month: "long", year: "numeric" });

// Se desplazan días de calendario, no períodos de 24 h a partir de la medianoche local.
function dateAt(day: string, offset: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date;
}

const shift = (day: string, offset: number) => dateAt(day, offset).toISOString().slice(0, 10);

export function getCalendar(param: unknown) {
  const today = toHavanaInput(new Date()).slice(0, 10);
  const input = z.iso.date().safeParse(param);
  const selected = input.success && input.data >= "1990-01-01" && input.data <= "2100-12-31" ? input.data : today;
  const url = (day: string) => day === today ? "/hoy" : `/hoy?dia=${day}`;
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = dateAt(selected, i - 3);
    const key = date.toISOString().slice(0, 10);
    return {
      key, url: url(key), day: date.getUTCDate(), full: longDate.format(date),
      label: key === today ? "Hoy" : weekday.format(date).replace(".", ""),
    };
  });
  return {
    today, selected, week, label: longDate.format(dateAt(selected, 0)),
    prev: url(shift(selected, -7)), next: url(shift(selected, 7)),
  };
}

/** Incluye señales que comenzaron ayer y siguen en directo después de medianoche. */
export async function getDayEvents(day: string, today: boolean) {
  const start = fromHavanaInput(`${day}T00:00`);
  const end = fromHavanaInput(`${shift(day, 1)}T00:00`);
  return db.select(eventListFields).from(events).innerJoin(sports, eq(sports.id, events.sportId))
    .where(or(
      and(gte(events.startTime, start), lt(events.startTime, end)),
      today ? eq(events.status, "live") : undefined,
    ))
    .orderBy(asc(events.startTime));
}
