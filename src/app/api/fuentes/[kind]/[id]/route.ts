import { getCurrentUser } from "@/lib/auth";
import { getChannel } from "@/lib/channels";
import { getEvent, isUuid } from "@/lib/events";
import { getFreshStream } from "@/lib/stream-resolver";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Devuelve la señal vigente de un canal (canal/:id) o evento (evento/:id).
 * El reproductor la pide al empezar y cada vez que el token está por vencer o falla.
 * ?force=1 fuerza una nueva lectura del origen (con límite de frecuencia).
 */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!isUuid(id) || (kind !== "canal" && kind !== "evento")) return json({ error: "No encontrado." }, 404);

  const user = await getCurrentUser();
  if (!user) return json({ error: "Entra a tu cuenta para ver la señal." }, 401);

  const item = kind === "canal" ? await getChannel(id) : await getEvent(id);
  if (!item) return json({ error: "No encontrado." }, 404);
  if (item.isPremium && !user.canWatchPremium) {
    return json({ error: "Necesitas una suscripción activa para ver esta señal." }, 403);
  }

  const force = new URL(request.url).searchParams.get("force") === "1";
  const result = await getFreshStream(kind === "canal" ? "channel" : "event", id, { force });
  if (!result.ok) return json({ error: result.error }, 503);
  return json({ url: result.url, expiresAt: result.expiresAt?.toISOString() ?? null });
}
