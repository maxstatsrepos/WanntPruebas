import { ArrowLeft, LockKeyhole } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { ChannelGrid } from "@/components/channel-grid";
import { DataSaverToggle } from "@/components/data-saver-toggle";
import { AccessLabel } from "@/components/event-card";
import { Thumb, thumbSource } from "@/components/thumb";
import { ButtonLink, Wrap } from "@/components/ui";
import { VideoPlayer } from "@/components/video-player";
import { requireUser } from "@/lib/auth";
import { getChannel, listChannels } from "@/lib/channels";
import { isDataSaver } from "@/lib/data-saver";

export const metadata: Metadata = { title: "Ver canal", robots: { index: false } };

export default async function ChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/canales/${id}`);
  const [channel, guide, dataSaver] = await Promise.all([getChannel(id), listChannels(), isDataSaver()]);
  if (!channel) notFound();
  const other = guide.filter((item) => item.id !== id);
  const locked = channel.isPremium && !user.canWatchPremium;
  const playbackUrl = channel.sourceUrl ? `/api/hls/channel/${channel.id}/index.m3u8` : channel.streamUrl;

  return (
    <Wrap className="max-w-6xl!">
      <Link href="/canales" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-polvo hover:text-white"><ArrowLeft size={16} aria-hidden /> Todos los canales</Link>
      <AutoRefresh seconds={dataSaver ? 120 : 45} />
      {locked ? (
        <div className="relative isolate flex min-h-64 flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl bg-ranura px-4 py-7 text-center sm:aspect-video">
          <div aria-hidden className="absolute inset-0 -z-10 opacity-20 [&>*]:size-full">
            <Thumb {...channel} dataSaver={dataSaver} eager sizes="100vw" />
          </div>
          <LockKeyhole size={32} aria-hidden />
          <h2 className="text-2xl sm:text-3xl">Suscríbete para ver</h2>
          <p className="max-w-prose">Este canal está incluido en todos los planes Premium.</p>
          <ButtonLink href="/suscripcion">Ver los planes</ButtonLink>
        </div>
      ) : playbackUrl ? (
        <VideoPlayer
          key={channel.id}
          kind="channel"
          streamId={channel.id}
          title={channel.name}
          dataSaver={dataSaver}
          ended={false}
          src={playbackUrl}
          poster={dataSaver ? null : thumbSource(channel.thumbnail, channel.sportSlug)}
        />
      ) : (
        <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl bg-ranura px-6 py-10 text-center sm:aspect-video">
          <h2 className="text-2xl">Actualizando la señal…</h2>
          <p className="max-w-prose text-polvo">Estamos obteniendo el enlace vigente de la fuente. Recarga la página en unos segundos.</p>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-start justify-between gap-5">
        <div>
          <AccessLabel premium={channel.isPremium} />
          <h1 className="mt-1.5 text-3xl">{channel.name}</h1>
          {channel.description && <p className="mt-3 max-w-prose text-[.95rem] leading-relaxed whitespace-pre-line text-polvo">{channel.description}</p>}
        </div>
        <DataSaverToggle on={dataSaver} />
      </div>
      {other.length > 0 && <section className="mt-12"><h2 className="mb-5 text-2xl">Más canales</h2><ChannelGrid channels={other} dataSaver={dataSaver} canWatchPremium={user.canWatchPremium} /></section>}
    </Wrap>
  );
}
