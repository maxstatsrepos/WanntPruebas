import { CalendarDays, ChevronLeft, ChevronRight, Clock3, LayoutGrid, Radio } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { EventGrid, Schedule } from "@/components/event-card";
import { ButtonLink, Empty, Wrap } from "@/components/ui";
import { getCalendar, getDayEvents } from "@/lib/agenda";
import { requireUser } from "@/lib/auth";
import { isDataSaver } from "@/lib/data-saver";
import { syncEventStatuses } from "@/lib/events";

export const metadata: Metadata = { title: "Hoy", robots: { index: false } };

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const calendar = getCalendar((await searchParams).dia);
  const { selected, today, label, week } = calendar;
  const isToday = selected === today;
  const user = await requireUser(isToday ? "/hoy" : `/hoy?dia=${selected}`);
  await syncEventStatuses();
  const [events, dataSaver] = await Promise.all([getDayEvents(selected, isToday), isDataSaver()]);
  const live = events.filter((event) => event.status === "live");
  const upcoming = events.filter((event) => event.status === "upcoming");
  const ended = events.filter((event) => event.status === "ended");
  const arrow = "grid h-14 w-7 shrink-0 place-items-center rounded-xl text-polvo hover:bg-white/5 hover:text-white sm:w-10";

  return (
    <Wrap>
      {isToday && !dataSaver && <AutoRefresh seconds={60} />}
      <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:grid sm:grid-cols-[1fr_auto] sm:gap-y-2">
        <h1 className="text-3xl sm:text-4xl">{isToday ? "Hoy" : "Programación"}</h1>
        <div className="flex flex-wrap gap-2 sm:col-start-2 sm:row-span-2 sm:row-start-1">
          {!isToday && <ButtonLink href="/hoy" small><CalendarDays size={17} aria-hidden />Volver a hoy</ButtonLink>}
          <ButtonLink href="/eventos" small variant="secondary"><LayoutGrid size={17} aria-hidden />Ver cartelera</ButtonLink>
        </div>
        <p className="w-full text-sm text-polvo first-letter:uppercase sm:text-base">{label}</p>
      </header>

      <nav className="mt-5 flex sm:mt-7 items-center gap-1 rounded-2xl border border-white/10 bg-tablero/80 p-1.5 sm:gap-3 sm:p-2.5" aria-label="Calendario">
        <Link className={arrow} href={calendar.prev} prefetch={false} aria-label="Semana anterior"><ChevronLeft size={20} /></Link>
        <div className="grid min-w-0 flex-1 grid-cols-5 gap-1 sm:grid-cols-7 sm:gap-2">
          {week.map(({ key, day, url, label: short, full }, i) => (
            <Link key={key} href={url} aria-label={full} aria-current={key === selected ? "date" : undefined} prefetch={false} scroll={false}
              className={`flex min-h-[4.25rem] flex-col items-center justify-center gap-0.5 rounded-xl font-semibold transition-colors ${i === 0 || i === 6 ? "hidden sm:flex" : ""} ${key === selected ? "accent-button" : "text-polvo hover:bg-white/5 hover:text-white"}`}>
              <span className="text-[.73rem] font-medium capitalize sm:text-[.82rem]">{short}</span>
              <span className="text-lg tracking-tight text-white tabular-nums sm:text-xl">{day}</span>
            </Link>
          ))}
        </div>
        <Link className={arrow} href={calendar.next} prefetch={false} aria-label="Semana siguiente"><ChevronRight size={20} /></Link>
      </nav>
      <p className="mt-2.5 flex items-center justify-end gap-1.5 text-xs text-polvo"><Clock3 size={13} aria-hidden /> Hora de Cuba</p>

      <div className="mt-6 flex flex-col gap-10">
        {live.length > 0 && (
          <section>
            <h2 className="mb-5 flex items-center gap-2.5 text-2xl"><Radio className="text-numero" size={24} aria-hidden /> En vivo ahora</h2>
            <EventGrid events={live} dataSaver={dataSaver} eager />
          </section>
        )}
        {upcoming.length > 0 && (
          <section>
            <h2 className="mb-5 text-2xl">{isToday ? "Más tarde" : "Eventos programados"}</h2>
            <Schedule events={upcoming} premium={user.canWatchPremium} dataSaver={dataSaver} />
          </section>
        )}
        {ended.length > 0 && (
          <section>
            <h2 className="mb-5 text-2xl">Finalizados</h2>
            <Schedule events={ended} premium={user.canWatchPremium} dataSaver={dataSaver} />
          </section>
        )}
        {!events.length && (
          <Empty action={<ButtonLink href="/canales" small>Ver canales<ChevronRight size={16} aria-hidden /></ButtonLink>}>
            No hay eventos para este día. Prueba con otra fecha o entra a los canales.
          </Empty>
        )}
      </div>
    </Wrap>
  );
}
