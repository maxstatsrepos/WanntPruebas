import { asc, isNotNull } from "drizzle-orm";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { resolveNowAction } from "@/actions/sources";
import { ActionForm, SubmitButton } from "@/components/form";
import { Badge, Empty, Wrap } from "@/components/ui";
import { db, ensureStreamSchema } from "@/db";
import { channels, events } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";

type Row = {
  kind: "Canal" | "Evento";
  id: string;
  name: string;
  sourceUrl: string;
  streamUrl: string | null;
  lastResolvedAt: Date | null;
  resolvedExpiresAt: Date | null;
  resolveError: string | null;
  editHref: string;
};

export default async function SourcesPage() {
  await requireAdmin();
  await ensureStreamSchema();
  const [channelRows, eventRows] = await Promise.all([
    db.select().from(channels).where(isNotNull(channels.sourceUrl)).orderBy(asc(channels.name)),
    db.select().from(events).where(isNotNull(events.sourceUrl)).orderBy(asc(events.title)),
  ]);
  const rows: Row[] = [
    ...channelRows.map((row) => ({
      kind: "Canal" as const,
      id: row.id,
      name: row.name,
      sourceUrl: row.sourceUrl!,
      streamUrl: row.streamUrl,
      lastResolvedAt: row.lastResolvedAt,
      resolvedExpiresAt: row.resolvedExpiresAt,
      resolveError: row.resolveError,
      editHref: `/admin/canales/${row.id}`,
    })),
    ...eventRows.map((row) => ({
      kind: "Evento" as const,
      id: row.id,
      name: row.title,
      sourceUrl: row.sourceUrl!,
      streamUrl: row.streamUrl,
      lastResolvedAt: row.lastResolvedAt,
      resolvedExpiresAt: row.resolvedExpiresAt,
      resolveError: row.resolveError,
      editHref: `/admin/eventos/${row.id}`,
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Wrap>
      <h1 className="text-3xl">Fuentes automáticas</h1>
      <p className="mt-3 max-w-prose text-polvo">
        Cada URL de origen se vuelve a leer antes de que su token caduque. Si una resolución falla, se conserva la señal anterior.
      </p>
      {rows.length === 0 ? (
        <div className="mt-8">
          <Empty>
            Todavía no hay fuentes automáticas. Edita un canal o un evento y añade su URL de origen (p. ej. https://tvf90.com/online.php?stream=espn2).
          </Empty>
        </div>
      ) : (
        <ul className="mt-8 flex flex-col gap-3">
          {rows.map((row) => (
            <li key={`${row.kind}-${row.id}`} className="rounded-2xl border border-raya bg-tablero p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-[.09em] text-numero uppercase">{row.kind}</p>
                  <h2 className="mt-1 text-lg font-semibold">
                    <Link href={row.editHref} className="hover:text-numero">{row.name}</Link>
                  </h2>
                  <p className="mt-1 max-w-full truncate text-sm text-polvo" title={row.sourceUrl}>{row.sourceUrl}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {row.resolveError ? (
                    <Badge tone="bad">Error</Badge>
                  ) : row.streamUrl ? (
                    <Badge tone="ok">Actualizado</Badge>
                  ) : (
                    <Badge tone="gold">Sin resolver</Badge>
                  )}
                  {row.resolvedExpiresAt && <Badge tone="muted">Vence {formatDateTime(row.resolvedExpiresAt)}</Badge>}
                </div>
              </div>
              {row.resolveError && <p className="mt-3 text-sm text-aviso">{row.resolveError}</p>}
              <p className="mt-3 text-sm text-polvo">
                {row.lastResolvedAt ? `Última resolución: ${formatDateTime(row.lastResolvedAt)}.` : "Todavía no se ha resuelto."}
                {row.streamUrl ? " Hay una señal guardada." : " No hay señal guardada todavía."}
              </p>
              <ActionForm action={resolveNowAction} className="mt-4">
                <input type="hidden" name="kind" value={row.kind === "Canal" ? "channel" : "event"} />
                <input type="hidden" name="id" value={row.id} />
                <SubmitButton small variant="secondary" pendingText="Resolviendo…">
                  <RefreshCw size={16} aria-hidden /> Resolver ahora
                </SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ul>
      )}
    </Wrap>
  );
}
