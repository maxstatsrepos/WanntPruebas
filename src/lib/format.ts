import type { Currency } from "@/types";

const TIME_ZONE = "America/Havana";

const timeFormat = new Intl.DateTimeFormat("es-CU", {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const dayFormat = new Intl.DateTimeFormat("es-CU", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
});
const dateFormat = new Intl.DateTimeFormat("es-CU", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
  year: "numeric",
});
const keyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const formatTime = (date: Date) => timeFormat.format(date);
export const formatDate = (date: Date) => dateFormat.format(date);
export const formatDateTime = (date: Date) => `${dateFormat.format(date)}, ${timeFormat.format(date)}`;

export function formatDay(date: Date) {
  const day = keyFormat.format(date);
  const now = Date.now();
  if (day === keyFormat.format(now)) return "Hoy";
  if (day === keyFormat.format(now + 86_400_000)) return "Mañana";
  if (day === keyFormat.format(now - 86_400_000)) return "Ayer";
  return dayFormat.format(date);
}

export function formatMoney(amount: number, currency: Currency) {
  const number = new Intl.NumberFormat("es-CU", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `${number} ${currency}`;
}

function wallClock(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Date → valor de <input type="datetime-local"> en hora de Cuba. */
export const toHavanaInput = wallClock;

/** Valor de <input type="datetime-local"> en hora de Cuba → Date. */
export function fromHavanaInput(value: string) {
  const target = Date.parse(`${value}:00Z`);
  let guess = target;
  // Dos pasadas bastan para resolver el cambio de horario de verano.
  for (let i = 0; i < 2; i++) {
    guess += target - Date.parse(`${wallClock(new Date(guess))}:00Z`);
  }
  return new Date(guess);
}
