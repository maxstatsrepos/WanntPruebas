import type { Metadata } from "next";
import Link from "next/link";
import { EventGrid } from "@/components/event-card";
import { ButtonLink, Empty, Wrap } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { isDataSaver } from "@/lib/data-saver";
import { listEvents, listSports, syncEventStatuses } from "@/lib/events";
import type { EventStatus } from "@/types";

export const metadata: Metadata = {
  title: "Cartelera",
  robots: { index: false },
  description: "Cartelera de deportes en vivo, próximos y finalizados. Filtra por deporte.",
};

const SECTIONS: { status: EventStatus; title: string; filter: string }[] = [
  { status: "live", title: "En vivo ahora", filter: "En vivo" },
  { status: "upcoming", title: "Próximos eventos", filter: "Próximos" },
  { status: "ended", title: "Finalizados", filter: "Finalizados" },
];

type Search = Promise<Record<string, string | string[] | undefined>>;

function Filter({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={`flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-md px-4 font-semibold ${
        active ? "bg-numero text-noche" : "bg-tablero hover:bg-raya"
      }`}
    >
      {children}
    </Link>
  );
}

export default async function EventsPage({ searchParams }: { searchParams: Search }) {
  await requireUser("/eventos");
  await syncEventStatuses();
  const params = await searchParams;
  const sports = await listSports();
  const sport = sports.find((item) => item.slug === params.deporte)?.slug;
  const status = SECTIONS.find((item) => item.status === params.estado)?.status;

  const href = (next: { sport?: string; status?: string }) => {
    const query = new URLSearchParams();
    if (next.sport) query.set("deporte", next.sport);
    if (next.status) query.set("estado", next.status);
    return query.size ? `/eventos?${query}` : "/eventos";
  };

  const [dataSaver, sections] = await Promise.all([
    isDataSaver(),
    Promise.all(
      SECTIONS.filter((section) => !status || section.status === status).map(async (section) => ({
        ...section,
        events: await listEvents({ status: section.status, sport }),
      })),
    ),
  ]);
  const filled = sections.filter((section) => section.events.length > 0);

  return (
    <Wrap>
      <h1 className="text-3xl sm:text-4xl">Cartelera</h1>
      <nav aria-label="Filtrar por deporte" className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Filter href={href({ status })} active={!sport}>Todos los deportes</Filter>
        {sports.map((item) => (
          <Filter key={item.id} href={href({ sport: item.slug, status })} active={sport === item.slug}>{item.name}</Filter>
        ))}
      </nav>
      <nav aria-label="Filtrar por estado" className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Filter href={href({ sport })} active={!status}>Todos</Filter>
        {SECTIONS.map((item) => (
          <Filter key={item.status} href={href({ sport, status: item.status })} active={status === item.status}>{item.filter}</Filter>
        ))}
      </nav>

      {filled.length === 0 && (
        <div className="mt-10">
          <Empty action={(sport || status) && <ButtonLink href="/eventos" variant="secondary" small>Quitar los filtros</ButtonLink>}>
            No encontramos eventos con esos filtros.
          </Empty>
        </div>
      )}
      {filled.map((section, index) => (
        <section key={section.status} className="mt-10">
          <h2 className="mb-5 text-2xl">{section.title}</h2>
          <EventGrid events={section.events} dataSaver={dataSaver} eager={index === 0} />
        </section>
      ))}
    </Wrap>
  );
}
