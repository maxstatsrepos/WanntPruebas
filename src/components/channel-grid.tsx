import { LockKeyhole, Play } from "lucide-react";
import Link from "next/link";
import { AccessLabel } from "@/components/event-card";
import { Thumb } from "@/components/thumb";
import type { ListedChannel } from "@/lib/channels";

type Props = { channels: ListedChannel[]; dataSaver: boolean; canWatchPremium: boolean };

export function ChannelGrid({ channels, dataSaver, canWatchPremium }: Props) {
  const columns = channels.length === 4 ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3";
  return (
    <div className={`grid grid-cols-1 gap-5 ${columns}`}>
      {channels.map((channel) => {
        const locked = !canWatchPremium && channel.isPremium;
        return (
          <Link key={channel.id} href={`/canales/${channel.id}`} prefetch={false}
            className="group relative isolate flex min-h-[12.5rem] flex-col justify-between gap-7 overflow-hidden rounded-2xl border border-white/10 bg-tablero p-5 transition-colors hover:border-acento sm:min-h-56 xl:min-h-60">
            <div aria-hidden className="absolute inset-0 -z-20 transition-transform duration-500 group-hover:scale-[1.045] [&>*]:size-full [&>img]:object-[center_20%]">
              <Thumb {...channel} dataSaver={dataSaver} sizes="(min-width: 1400px) 575px, (min-width: 640px) 50vw, 100vw" />
            </div>
            <span className="absolute inset-0 -z-10 bg-[linear-gradient(25deg,#060610_4%,#0c071ab5_40%,#0a091132_93%)]" />
            <span className="inline-flex items-center self-start rounded-lg bg-black/65 px-2.5 py-1.5 backdrop-blur-sm"><AccessLabel premium={channel.isPremium} /></span>
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="mb-1.5 text-[.75rem] font-semibold tracking-[.12em] text-[#d6c8f4] uppercase">{channel.sportName}</p>
                <h3 className="ml-0.5 -skew-x-6 font-poster text-[1.82rem] sm:text-[2rem] font-normal tracking-normal text-white uppercase">{channel.name}</h3>
              </div>
              <span className="grid size-11 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur transition-colors group-hover:bg-acento">
                {locked ? <LockKeyhole size={18} aria-label="Bloqueado" /> : <Play size={17} className="ml-0.5" fill="currentColor" aria-hidden />}
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
