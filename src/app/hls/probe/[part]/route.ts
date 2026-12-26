import { getCurrentUser } from "@/lib/auth";
import {
  assertPublicHttps,
  fetchManifestText,
  normalizeHttpsInput,
  rewritePlaylist,
  scrapeValidStream,
  verifyProxyTarget,
} from "@/lib/stream-resolver";

export const dynamic = "force-dynamic";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const PROBE_ID = "00000000-0000-0000-0000-000000000000";
const CACHE_TTL_MS = 60_000;
const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  Pragma: "no-cache",
};

const probeCache = new Map<string, { url: string; referer?: string; expiresAt: number }>();

export async function GET(
  request: Request,
  { params }: { params: Promise<{ part: string }> },
) {
  const { part } = await params;
  if (part !== "index.m3u8" && part !== "sub" && part !== "seg") {
    return new Response("No encontrado", { status: 404 });
  }

  const user = await getCurrentUser();
  if (!user?.isAdmin) return new Response("No autorizado", { status: user ? 403 : 401 });

  const { searchParams } = new URL(request.url);

  if (part === "index.m3u8") {
    const source = normalizeHttpsInput(searchParams.get("source"));
    if (!source) return new Response("Falta la URL de origen", { status: 400 });

    let referer: string | undefined;
    try {
      const parsed = await assertPublicHttps(source);
      referer = `${parsed.origin}/`;
    } catch (error) {
      return new Response(error instanceof Error ? error.message : "URL no válida", { status: 400 });
    }

    let manifestBody: string | undefined;
    let finalUrl: string | undefined;

    const cached = probeCache.get(source);
    if (cached && cached.expiresAt > Date.now() && searchParams.get("fresh") !== "1") {
      const fetched = await fetchManifestText(cached.url, cached.referer).catch(() => null);
      if (fetched?.ok) {
        manifestBody = fetched.body;
        finalUrl = fetched.finalUrl;
      }
    }

    if (!manifestBody) {
      try {
        const res = await scrapeValidStream(source);
        const target = res.finalUrl ?? res.scraped.url;
        const ref = res.scraped.headers.referer ?? referer;
        probeCache.set(source, { url: target, referer: ref, expiresAt: Date.now() + CACHE_TTL_MS });
        if (res.manifestBody) {
          manifestBody = res.manifestBody;
          finalUrl = target;
        } else {
          const fetched = await fetchManifestText(target, ref);
          if (fetched.ok) {
            manifestBody = fetched.body;
            finalUrl = fetched.finalUrl;
          }
        }
      } catch (error) {
        return new Response(error instanceof Error ? error.message : "No se pudo probar la fuente", {
          status: 502,
          headers: NO_STORE,
        });
      }
    }

    if (!manifestBody || !finalUrl) {
      return new Response("La señal no respondió como lista HLS", { status: 502, headers: NO_STORE });
    }

    const rewritten = await rewritePlaylist(manifestBody, finalUrl, {
      userId: user.id,
      kind: "channel",
      id: PROBE_ID,
      referer,
      baseRoute: "/api/hls/probe",
    });

    return new Response(rewritten, {
      status: 200,
      headers: { "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8", ...NO_STORE },
    });
  }

  const targetUrl = searchParams.get("u") ?? "";
  const referer = searchParams.get("r") ?? "";
  const exp = Number(searchParams.get("exp") ?? "0");
  const sig = searchParams.get("sig") ?? "";

  const valid = await verifyProxyTarget({
    userId: user.id,
    kind: "channel",
    id: PROBE_ID,
    targetUrl,
    referer,
    exp,
    sig,
  });
  if (!valid) return new Response("No autorizado", { status: 403, headers: NO_STORE });

  if (part === "sub") {
    const fetched = await fetchManifestText(targetUrl, referer || undefined).catch(() => null);
    if (!fetched?.ok) return new Response("Sub-lista no disponible", { status: 502, headers: NO_STORE });
    const rewritten = await rewritePlaylist(fetched.body, fetched.finalUrl, {
      userId: user.id,
      kind: "channel",
      id: PROBE_ID,
      referer: referer || undefined,
      baseRoute: "/api/hls/probe",
    });
    return new Response(rewritten, {
      status: 200,
      headers: { "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8", ...NO_STORE },
    });
  }

  await assertPublicHttps(targetUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const upstream = await fetch(targetUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": USER_AGENT, ...(referer ? { Referer: referer } : {}) },
    });
    if (!upstream.ok || !upstream.body) {
      return new Response("Fragmento no disponible", { status: upstream.status || 502, headers: NO_STORE });
    }
    const headers = new Headers(NO_STORE);
    headers.set("Content-Type", upstream.headers.get("content-type") || "video/MP2T");
    return new Response(upstream.body, { status: upstream.status, headers });
  } finally {
    clearTimeout(timer);
  }
}
