import { eq } from "drizzle-orm";
import { db, ensureStreamSchema } from "@/db";
import { channels, events } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/events";
import {
  assertPublicHttps,
  fetchManifestText,
  resolveSource,
  rewritePlaylist,
  verifyProxyTarget,
  type StreamKind,
} from "@/lib/stream-resolver";

export const dynamic = "force-dynamic";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const SEG_TIMEOUT_MS = 12_000;
const STALE_MS = 120_000;
const REFRESH_AHEAD_MS = 30_000;

const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  Pragma: "no-cache",
};

function isSourceDue(row: {
  streamUrl: string | null;
  lastResolvedAt: Date | null;
  resolvedExpiresAt: Date | null;
}) {
  const now = Date.now();
  if (!row.streamUrl || !row.lastResolvedAt) return true;
  if (row.resolvedExpiresAt && row.resolvedExpiresAt.getTime() < now + REFRESH_AHEAD_MS) return true;
  return now - row.lastResolvedAt.getTime() > STALE_MS;
}

function originReferer(sourceUrl: string | null): string | undefined {
  if (!sourceUrl) return undefined;
  try {
    return `${new URL(sourceUrl).origin}/`;
  } catch {
    return undefined;
  }
}

function swapOriginAndToken(segmentUrl: string, freshPlaylistUrl: string): string {
  const target = new URL(segmentUrl);
  const fresh = new URL(freshPlaylistUrl);
  target.protocol = fresh.protocol;
  target.host = fresh.host;
  if (fresh.search) target.search = fresh.search;
  return target.toString();
}

async function fetchSegmentUpstream(url: string, referer: string | undefined, range: string | null) {
  await assertPublicHttps(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEG_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        ...(referer ? { Referer: referer } : {}),
        ...(range ? { Range: range } : {}),
      },
    });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string; id: string; part: string }> },
) {
  const { kind, id, part } = await params;
  if ((kind !== "channel" && kind !== "event") || !isUuid(id)) {
    return new Response("Parámetros no válidos", { status: 400 });
  }
  if (part !== "index.m3u8" && part !== "sub" && part !== "seg") {
    return new Response("Recurso no encontrado", { status: 404 });
  }

  const user = await getCurrentUser();
  if (!user) return new Response("No autenticado", { status: 401 });

  await ensureStreamSchema();
  const table = kind === "channel" ? channels : events;
  const [row] = await db.select().from(table).where(eq(table.id, id));
  if (!row) return new Response("No encontrado", { status: 404 });

  if (kind === "channel" && "isActive" in row && !row.isActive && !user.isAdmin) {
    return new Response("No encontrado", { status: 404 });
  }
  if (row.isPremium && !user.canWatchPremium) {
    return new Response("Requiere suscripción Premium", { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const streamKind = kind as StreamKind;
  const defaultReferer = originReferer(row.sourceUrl);

  if (part === "index.m3u8") {
    const force = searchParams.get("fresh") === "1";
    let manifestBody: string | undefined;
    let finalUrl: string | undefined;

    if (row.sourceUrl && (force || isSourceDue(row))) {
      const resolved = await resolveSource(streamKind, id);
      if (resolved.ok) {
        manifestBody = resolved.manifestBody;
        finalUrl = resolved.finalUrl ?? resolved.url;
      }
    }

    if (!manifestBody) {
      const currentUrl = finalUrl ?? row.streamUrl;
      if (currentUrl) {
        const fetched = await fetchManifestText(currentUrl, defaultReferer).catch(() => null);
        if (fetched?.ok) {
          manifestBody = fetched.body;
          finalUrl = fetched.finalUrl;
        } else if (defaultReferer) {
          const retry = await fetchManifestText(currentUrl).catch(() => null);
          if (retry?.ok) {
            manifestBody = retry.body;
            finalUrl = retry.finalUrl;
          }
        }
      }

      // Si el enlace guardado caducó o dio 403/404, intercambiamos inmediatamente por el enlace vivo.
      if (!manifestBody && row.sourceUrl) {
        const recovered = await resolveSource(streamKind, id);
        if (recovered.ok) {
          manifestBody = recovered.manifestBody;
          finalUrl = recovered.finalUrl ?? recovered.url;
          if (!manifestBody) {
            const refetched = await fetchManifestText(finalUrl, defaultReferer).catch(() => null);
            if (refetched?.ok) {
              manifestBody = refetched.body;
              finalUrl = refetched.finalUrl;
            }
          }
        }
      }
    }

    if (!manifestBody || !finalUrl) {
      return new Response("La señal no respondió en este momento.", { status: 503, headers: NO_STORE });
    }

    const rewritten = await rewritePlaylist(manifestBody, finalUrl, {
      userId: user.id,
      kind: streamKind,
      id,
      referer: defaultReferer,
    });

    return new Response(rewritten, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
        ...NO_STORE,
      },
    });
  }

  // Para sub-listas y segmentos exigimos firma HMAC ligada al usuario y al canal/evento.
  const targetUrl = searchParams.get("u") ?? "";
  const referer = searchParams.get("r") ?? "";
  const exp = Number(searchParams.get("exp") ?? "0");
  const sig = searchParams.get("sig") ?? "";

  const valid = await verifyProxyTarget({
    userId: user.id,
    kind: streamKind,
    id,
    targetUrl,
    referer,
    exp,
    sig,
  });
  if (!valid) return new Response("Enlace expirado o no autorizado", { status: 403, headers: NO_STORE });

  if (part === "sub") {
    let fetched = await fetchManifestText(targetUrl, referer || defaultReferer).catch(() => null);
    if (!fetched?.ok && row.sourceUrl) {
      const recovered = await resolveSource(streamKind, id);
      if (recovered.ok) {
        const swapped = swapOriginAndToken(targetUrl, recovered.finalUrl ?? recovered.url);
        fetched = await fetchManifestText(swapped, referer || defaultReferer).catch(() => null);
      }
    }
    if (!fetched?.ok) {
      return new Response("Sub-lista no disponible", { status: 502, headers: NO_STORE });
    }
    const rewritten = await rewritePlaylist(fetched.body, fetched.finalUrl, {
      userId: user.id,
      kind: streamKind,
      id,
      referer: referer || defaultReferer,
    });
    return new Response(rewritten, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
        ...NO_STORE,
      },
    });
  }

  // part === "seg": retransmisión directa de fragmentos .ts / .aac / llaves AES sin buffering en RAM.
  const range = request.headers.get("range");
  let upstream = await fetchSegmentUpstream(targetUrl, referer || defaultReferer, range).catch(() => null);

  if ((!upstream || !upstream.ok) && row.sourceUrl) {
    const recovered = await resolveSource(streamKind, id);
    if (recovered.ok) {
      const swapped = swapOriginAndToken(targetUrl, recovered.finalUrl ?? recovered.url);
      upstream = await fetchSegmentUpstream(swapped, referer || defaultReferer, range).catch(() => null);
    }
  }

  if (!upstream || !upstream.ok || !upstream.body) {
    return new Response("Fragmento no disponible", { status: upstream?.status || 502, headers: NO_STORE });
  }

  const headers = new Headers(NO_STORE);
  headers.set("Content-Type", upstream.headers.get("content-type") || "video/MP2T");
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) headers.set("Content-Range", contentRange);

  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}
