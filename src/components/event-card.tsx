import { ChevronRight, Crown, LockKeyhole, Play } from "lucide-react";
import Link from "next/link";
import { Thumb } from "@/components/thumb";
import { Badge } from "@/components/ui";
import { formatDay, formatTime } from "@/lib/format";
import type { EventListItem } from "@/types";

type CardProps = { event: EventListItem; dataSaver: boolean; eager?: boolean };

export function AccessLabel({ premium }: { premium: boolean }) {
  return premium ? (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-oro"><Crown size={15} aria-hidden />Premium</span>
  ) : <span className="text-xs font-semibold text-cesped">Gratis</span>;
}

export function EventCard({ event, dataSaver, eager }: CardProps) {
  return (
    <Link href={`/eventos/${event.id}`} prefetch={false} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-raya bg-tablero transition-colors hover:border-acento/90">
      <div className="relative overflow-hidden bg-ranura">
        <div className={`transition-transform duration-300 group-hover:scale-[1.045] ${event.status === "ended" ? "opacity-70" : ""}`}>
          <Thumb {...event} dataSaver={dataSaver} eager={eager} sizes="(min-width: 1024px) 410px, (min-width: 640px) 50vw, 100vw" />
        </div>
        <div className="absolute inset-0 flex items-start justify-between bg-linear-to-t from-black/50 via-transparent to-black/15 p-3 sm:p-4">
          {event.status === "live" ? <Badge tone="live">EN VIVO</Badge> : <span className="rounded-md bg-black/70 px-2.5 py-1.5 text-xs font-semibold">{event.status === "ended" ? "Finalizado" : formatTime(event.startTime)}</span>}
          {event.status !== "upcoming" && <span aria-hidden className="grid size-10 place-items-center self-end rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-sm transition-colors group-hover:bg-acento"><Play fill="currentColor" size={16} className="ml-0.5" /></span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col p-4 sm:px-5 sm:py-[1.1rem]">
        <div className="mb-2 flex items-center justify-between gap-2"><span className="text-xs font-semibold tracking-[.09em] text-numero uppercase">{event.sportName}</span><AccessLabel premium={event.isPremium} /></div>
        <h3 className="mb-1.5 text-lg font-[660] tracking-[-.025em] sm:text-[1.24rem]">{event.title}</h3>
        <p className="mt-auto text-[.84rem] text-polvo">{formatDay(event.startTime)} · {formatTime(event.startTime)}</p>
      </div>
    </Link>
  );
}

export function EventGrid({ events, dataSaver, eager = false }: { events: EventListItem[]; dataSaver: boolean; eager?: boolean }) {
  return (
    <div className={`grid gap-5 sm:grid-cols-2 ${events.length > 2 ? "xl:grid-cols-3" : ""}`}>
      {events.map((event, index) => <EventCard key={event.id} event={event} dataSaver={dataSaver} eager={eager && index === 0} />)}
    </div>
  );
}

export function Schedule({ events, dataSaver, premium }: { events: EventListItem[]; dataSaver: boolean; premium: boolean }) {
  return (
    <ul className="divide-y divide-raya overflow-hidden rounded-2xl border border-raya bg-tablero/60">
      {events.map((event) => (
        <li key={event.id}>
          <Link href={`/eventos/${event.id}`} prefetch={false} className="group flex min-h-[5.7rem] items-center gap-3 px-3.5 py-4 transition-colors hover:bg-white/5 sm:gap-5 sm:px-6">
            <time className="w-[5.25rem] shrink-0 text-[.86rem] font-[650] tracking-tight whitespace-nowrap tabular-nums sm:w-24 sm:text-base" dateTime={event.startTime.toISOString()}>{formatTime(event.startTime)}</time>
            {!dataSaver && <div className="hidden w-28 shrink-0 overflow-hidden rounded-lg md:block"><Thumb {...event} dataSaver={false} sizes="112px" /></div>}
            <span className="mr-auto flex min-w-0 flex-col gap-1">
              <span className="text-xs font-medium text-numero">{event.sportName}</span>
              <span className="text-sm leading-snug font-[620] wrap-anywhere sm:text-base">{event.title}</span>
              <span className="sm:hidden"><AccessLabel premium={event.isPremium} /></span>
            </span>
            <span className="hidden items-center sm:flex"><AccessLabel premium={event.isPremium} /></span>
            {event.isPremium && !premium ? <LockKeyhole className="text-polvo" size={18} aria-hidden /> : <ChevronRight className="text-polvo group-hover:text-white" size={19} aria-hidden />}
          </Link>
        </li>
      ))}
    </ul>
  );
}
