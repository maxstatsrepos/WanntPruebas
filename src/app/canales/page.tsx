import { Plus, Radio } from "lucide-react";
import type { Metadata } from "next";
import { ChannelGrid } from "@/components/channel-grid";
import { EventGrid } from "@/components/event-card";
import { ButtonLink, Empty, Wrap } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listChannels } from "@/lib/channels";
import { isDataSaver } from "@/lib/data-saver";
import { listEvents, syncEventStatuses } from "@/lib/events";

export const metadata: Metadata = { title: "Canales", robots: { index: false } };

export default async function ChannelsPage() {
  const user = await requireUser("/canales");
  await syncEventStatuses();
  const [channels, dataSaver, live] = await Promise.all([listChannels(), isDataSaver(), listEvents({ status: "live", limit: 6 })]);
  return (
    <Wrap>
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl">Canales</h1>
          <p className="mt-2 text-polvo">Elige una señal para verla en tu pantalla.</p>
        </div>
        {user.isAdmin && <ButtonLink small href="/admin/canales/nuevo"><Plus size={17} aria-hidden />Crear canal</ButtonLink>}
      </header>
      {channels.length ? (
        <ChannelGrid channels={channels} dataSaver={dataSaver} canWatchPremium={user.canWatchPremium} />
      ) : (
        <Empty action={<ButtonLink small variant="secondary" href="/hoy">Ver la jornada</ButtonLink>}>Todavía no hay canales disponibles.</Empty>
      )}
      {live.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-5 flex items-center gap-2.5 text-2xl"><Radio size={22} className="text-numero" aria-hidden /> Eventos en vivo</h2>
          <EventGrid events={live} dataSaver={dataSaver} />
        </section>
      )}
    </Wrap>
  );
}
