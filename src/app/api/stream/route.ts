import { eq } from "drizzle-orm";
import { db, ensureStreamSchema } from "@/db";
import { channels, events } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/events";
import { ensureFreshSource, type StreamKind } from "@/lib/stream-resolver";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ ok: false, error: "No autenticado" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const kind = searchParams.get("kind");
  const id = searchParams.get("id");
  const force = searchParams.get("refresh") === "1" || searchParams.get("force") === "1";

  if ((kind !== "channel" && kind !== "event") || !id || !isUuid(id)) {
    return Response.json({ ok: false, error: "Parámetros no válidos" }, { status: 400 });
  }

  await ensureStreamSchema();
  const table = kind === "channel" ? channels : events;
  const [row] = await db.select().from(table).where(eq(table.id, id));
  if (!row) {
    return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  }

  if (kind === "channel" && "isActive" in row && !row.isActive && !user.isAdmin) {
    return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });
  }
  if (row.isPremium && !user.canWatchPremium) {
    return Response.json({ ok: false, error: "Requiere suscripción Premium" }, { status: 403 });
  }

  let resolvedUrl = row.streamUrl;
  let expiresAt = row.resolvedExpiresAt;

  if (row.sourceUrl) {
    const fresh = await ensureFreshSource(kind as StreamKind, id, { force });
    if (fresh) {
      resolvedUrl = fresh;
    }
    const [updated] = await db.select({ resolvedExpiresAt: table.resolvedExpiresAt }).from(table).where(eq(table.id, id));
    if (updated) expiresAt = updated.resolvedExpiresAt;
  }

  if (!resolvedUrl && !row.sourceUrl) {
    return Response.json({ ok: false, error: "Señal no disponible en este momento" }, { status: 503 });
  }

  const playbackUrl = row.sourceUrl ? `/api/hls/${kind}/${id}/index.m3u8` : resolvedUrl;

  return Response.json(
    {
      ok: true,
      streamUrl: playbackUrl,
      usesSource: Boolean(row.sourceUrl),
      expiresAt: expiresAt?.toISOString() ?? null,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        Pragma: "no-cache",
      },
    },
  );
}
