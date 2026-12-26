import { asc, eq } from "drizzle-orm";
import { Plus } from "lucide-react";
import Link from "next/link";
import { removeChannelAction } from "@/actions/channels";
import { ConfirmAction } from "@/components/form";
import { StreamTester } from "@/components/stream-tester";
import { Badge, ButtonLink, Empty, Wrap } from "@/components/ui";
import { db, ensureStreamSchema } from "@/db";
import { channels, sports } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { refreshDueSources } from "@/lib/stream-resolver";

export default async function AdminChannelsPage() {
  await requireAdmin();
  await ensureStreamSchema();
  await refreshDueSources();
  const rows = await db
    .select({ channel: channels, sportName: sports.name })
    .from(channels)
    .innerJoin(sports, eq(sports.id, channels.sportId))
    .orderBy(asc(channels.name));

  return (
    <Wrap>
      <header className="mb-8 flex flex-wrap items-center justify-between gap-5">
        <div>
          <h1 className="text-3xl">Canales</h1>
          <p className="mt-2 text-polvo">Señales permanentes, sin fecha ni hora de fin.</p>
        </div>
        <ButtonLink href="/admin/canales/nuevo"><Plus size={18} aria-hidden />Crear canal</ButtonLink>
      </header>
      {rows.length ? (
        <ul className="flex flex-col gap-3">
          {rows.map(({ channel, sportName }) => (
            <li key={channel.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-raya bg-tablero p-5">
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap gap-2">
                  <Badge tone={channel.isActive ? "ok" : "muted"}>{channel.isActive ? "Publicado" : "Oculto"}</Badge>
                  {channel.isPremium && <Badge tone="gold">Premium</Badge>}
                  {channel.sourceUrl && (
                    <Badge tone={channel.resolveError ? "bad" : "muted"}>
                      {channel.resolveError ? "Error en fuente" : "Fuente auto"}
                    </Badge>
                  )}
                </div>
                <h2 className="text-[1.12rem]">
                  {channel.isActive ? <Link href={`/canales/${channel.id}`} className="hover:text-numero">{channel.name}</Link> : channel.name}
                </h2>
                <p className="mt-1 text-sm text-polvo">{sportName}</p>
                {channel.resolveError && (
                  <p className="mt-1 text-xs text-aviso">{channel.resolveError}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <StreamTester
                  url={channel.streamUrl ?? ""}
                  sourceUrl={channel.sourceUrl ?? undefined}
                  kind="channel"
                  streamId={channel.id}
                />
                <ButtonLink variant="secondary" href={`/admin/canales/${channel.id}`} small>Editar</ButtonLink>
                <ConfirmAction action={removeChannelAction} trigger="Eliminar" title="¿Eliminar el canal?" confirm="Sí, eliminarlo" variant="danger">
                  <input type="hidden" name="id" value={channel.id} />
                  <p>Se eliminará “{channel.name}”. Si solo quieres ocultarlo, edita el canal y desmarca «Publicado».</p>
                </ConfirmAction>
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty>Todavía no tienes canales. Crea uno con el enlace m3u8 o la URL de origen de tu proveedor.</Empty>}
    </Wrap>
  );
}
