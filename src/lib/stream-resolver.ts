import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNotNull, or } from "drizzle-orm";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { db, ensureStreamSchema } from "@/db";
import { channels, events } from "@/db/schema";
import { getAuthSecret } from "@/lib/auth-secret";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 8_000;
const MANIFEST_TIMEOUT_MS = 3_500;
const MAX_IFRAME_HOPS = 3;
const MAX_SCRAPE_ATTEMPTS = 3;

/**
 * Los enlaces obtenidos por web scraping (p. ej. ftlly.com de tvf90.com)
 * caducan rápido y están atados a la IP del servidor que los solicitó.
 * Mantenemos un TTL corto (2.5 min) y servimos la señal a través del proxy
 * /api/hls para que la IP de salida coincida siempre con el token.
 */
const MAX_TOKEN_TTL_MS = 150_000; // 2.5 minutos
const STALE_MS = 120_000; // 2 minutos
const GRACE_ALIVE_MS = 25_000; // 25s de gracia tras resolver antes de sondear de nuevo
const REFRESH_AHEAD_MS = 30_000; // 30s antes de expirar
const CHECK_THROTTLE_MS = 15_000;
const MAX_PER_RUN = 10;

export type StreamKind = "channel" | "event";

export type ScrapedStream = {
  url: string;
  expiresAt: Date;
  pageOrigin: string;
  /** Cabeceras que la página de origen pedía usar (referer, cookie…). */
  headers: Record<string, string>;
};

export type ResolveResult =
  | { ok: true; url: string; expiresAt: Date; manifestBody?: string; finalUrl?: string }
  | { ok: false; error: string };

let lastCheckAt = 0;
let checking: Promise<void> | null = null;
const inFlightResolves = new Map<string, Promise<ResolveResult>>();

/** Normaliza entradas de URL recortando espacios y agregando https:// si falta el esquema. */
export function normalizeHttpsInput(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^\//.test(trimmed) || /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/** Distingue una lista HLS directa (.m3u8) de una página web de origen (ej. online.php?stream=…). */
export function isDirectHlsUrl(url: string): boolean {
  return /\.m3u8(?:$|[?#])/i.test(url) || /\/m3u8(?:$|[/?#])/i.test(url);
}

/**
 * Si el administrador pega una página web (como tvf90.com/online.php?stream=espn2)
 * en el campo de enlace m3u8 o en Cargar la jornada, la trata automáticamente como sourceUrl.
 */
export function splitStreamAndSource(
  rawStreamUrl: string,
  rawSourceUrl: string,
): { streamUrl: string; sourceUrl: string } {
  const streamUrl = rawStreamUrl.trim();
  const sourceUrl = rawSourceUrl.trim();
  if (!sourceUrl && streamUrl && !isDirectHlsUrl(streamUrl)) {
    return { streamUrl: "", sourceUrl: streamUrl };
  }
  return { streamUrl, sourceUrl };
}

function isPrivateIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    return (
      lower === "::1" ||
      lower.startsWith("fe80:") ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("::ffff:127.") ||
      lower.startsWith("::ffff:10.") ||
      lower.startsWith("::ffff:192.168.") ||
      lower.startsWith("::ffff:169.254.")
    );
  }
  return true;
}

export async function assertPublicHttps(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("La URL de origen no es válida.");
  }
  if (url.protocol !== "https:") throw new Error("La URL de origen debe empezar con https://.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Ese origen no es público.");
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Ese origen no es público.");
    return url;
  }
  try {
    const addresses = await lookup(host, { all: true, verbatim: true });
    if (addresses.length === 0 || addresses.some((entry) => isPrivateIp(entry.address))) {
      throw new Error("Ese origen no es público.");
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("no es público")) throw error;
    throw new Error("No se pudo comprobar el dominio de origen.");
  }
  return url;
}

async function fetchText(url: string, referer?: string): Promise<string> {
  const target = await assertPublicHttps(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(target.toString(), {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "es,es-ES;q=0.9,en;q=0.7",
        Referer: referer ?? `${target.origin}/`,
      },
    });
    if (!response.ok) throw new Error(`El origen respondió ${response.status}.`);
    const text = await response.text();
    if (text.length > 2_000_000) throw new Error("La página de origen es demasiado grande.");
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("La página de origen tardó demasiado en responder.");
    }
    throw error instanceof Error ? error : new Error("No se pudo leer la página de origen.");
  } finally {
    clearTimeout(timer);
  }
}

function safeAbsoluteUrl(value: string, base: string): string | null {
  try {
    const clean = value.replace(/&amp;/g, "&").replace(/[),;\]]+$/, "").trim();
    const resolved = new URL(clean, base);
    if (resolved.protocol !== "https:" && resolved.protocol !== "http:") return null;
    if (resolved.protocol === "http:") resolved.protocol = "https:";
    return resolved.toString();
  } catch {
    return null;
  }
}

function extractIframeUrls(html: string, base: string): string[] {
  const urls: string[] = [];
  for (const match of html.matchAll(/<iframe\b[^>]*?\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) {
    const raw = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!raw || /^(?:about:|data:|javascript:)/i.test(raw)) continue;
    if (/block\.html|googletagmanager|doubleclick|googlesyndication/i.test(raw)) continue;
    const abs = safeAbsoluteUrl(raw, base);
    if (abs && !urls.includes(abs)) urls.push(abs);
  }
  return urls;
}

function decodeEmbeddedScripts(html: string): string {
  const parts = [html, html.replace(/\\\//g, "/")];
  for (const match of html.matchAll(/atob\(\s*["']([A-Za-z0-9+/=]{16,})["']\s*\)/g)) {
    try {
      parts.push(Buffer.from(match[1], "base64").toString("utf8"));
    } catch {
      // Ignorar cadenas que no sean base64 válido.
    }
  }
  for (const match of html.matchAll(/\[(?:\s*["'][^"']{1,4}["']\s*,){8,}\s*["'][^"']{1,4}["']\s*\]\.join\(\s*["']["']\s*\)/g)) {
    const joined = Array.from(match[0].matchAll(/["']([^"']*)["']/g), (m) => m[1])
      .slice(0, -1)
      .join("");
    if (joined) parts.push(joined.replace(/\\\//g, "/"));
  }
  return parts.join("\n");
}

function extractM3u8(html: string, base: string): string | null {
  const haystack = decodeEmbeddedScripts(html);
  const found = new Set<string>();
  for (const match of haystack.matchAll(/https?:\/\/[^\s"'<>\\`]+\.m3u8[^\s"'<>\\`]*/gi)) {
    const abs = safeAbsoluteUrl(match[0], base);
    if (abs) found.add(abs);
  }
  for (const match of haystack.matchAll(/(?<![:\w/.-])\/[^\s"'<>\\`]+\.m3u8[^\s"'<>\\`]*/g)) {
    const abs = safeAbsoluteUrl(match[0], base);
    if (abs) found.add(abs);
  }
  const candidates = [...found];
  if (candidates.length === 0) return null;
  return candidates.find((url) => /[?&]token=/i.test(url)) ?? candidates[0] ?? null;
}

/** Busca bloques "headers": { … } / referer / cookie / user-agent en la página. */
function extractHeaders(html: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const patterns: Array<[RegExp, string]> = [
    [/(?:"|')?(?:referer|referrer)(?:"|')?\s*[:=]\s*["']([^"']+)["']/i, "referer"],
    [/(?:"|')?cookie(?:"|')?\s*[:=]\s*["']([^"']+)["']/i, "cookie"],
    [/(?:"|')?(?:user-agent|user_agent|userAgent)(?:"|')?\s*[:=]\s*["']([^"']+)["']/i, "user-agent"],
  ];
  for (const [pattern, name] of patterns) {
    const value = pattern.exec(html)?.[1]?.trim();
    if (!value || value.length < 3) continue;
    if (name === "referer" && !/^https?:\/\//i.test(value)) continue;
    headers[name] = value;
  }
  return headers;
}

/**
 * Calcula la expiración del enlace acotada a 2.5 minutos para renovar
 * los tokens dinámicos antes de que el CDN los invalide.
 */
export function parseTokenExpiry(url: string): Date {
  const maxExpiry = new Date(Date.now() + MAX_TOKEN_TTL_MS);
  const token = /[?&]token=([^&"'\s]+)/i.exec(url)?.[1];
  if (!token) return maxExpiry;
  const parts = token.split("-").filter(Boolean);
  for (const part of parts) {
    if (/^\d{10}$/.test(part)) {
      const date = new Date(Number(part) * 1000);
      if (date.getTime() > Date.now()) {
        return date.getTime() < maxExpiry.getTime() ? date : maxExpiry;
      }
    }
  }
  return maxExpiry;
}

/** Descarga y valida un manifest HLS en el servidor (con timeouts cortos). */
export async function fetchManifestText(
  url: string,
  referer?: string,
): Promise<{ ok: true; body: string; finalUrl: string } | { ok: false; status: number; error: string }> {
  const target = await assertPublicHttps(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MANIFEST_TIMEOUT_MS);
  try {
    const response = await fetch(target.toString(), {
      method: "GET",
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/vnd.apple.mpegurl,application/x-mpegURL,*/*",
        ...(referer ? { Referer: referer } : {}),
      },
    });
    if (!response.ok) {
      return { ok: false, status: response.status, error: `El servidor respondió ${response.status}.` };
    }
    const body = await response.text();
    if (!body.includes("#EXTM3U")) {
      return { ok: false, status: response.status, error: "La respuesta no es una lista HLS válida." };
    }
    return { ok: true, body, finalUrl: response.url || target.toString() };
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "El servidor de video tardó demasiado."
        : "No se pudo conectar con el servidor de video.";
    return { ok: false, status: 0, error: message };
  } finally {
    clearTimeout(timer);
  }
}

export async function isStreamAlive(url: string, referer?: string): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await fetchManifestText(url, referer);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Lee la página de origen y devuelve la URL .m3u8 vigente.
 * Sigue cadenas de iframes (ej. online.php → /5.php → .m3u8 con token).
 */
export async function scrapeStream(sourceUrl: string): Promise<ScrapedStream> {
  const start = await assertPublicHttps(sourceUrl);
  const visited = new Set<string>();
  const queue: Array<{ url: string; referer?: string; depth: number }> = [
    { url: start.toString(), depth: 0 },
  ];
  let fallback: ScrapedStream | null = null;

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current.url)) continue;
    visited.add(current.url);

    let html: string;
    try {
      html = await fetchText(current.url, current.referer);
    } catch (error) {
      if (current.depth === 0) throw error;
      continue;
    }

    const pageOrigin = new URL(current.url).origin;
    const direct = extractM3u8(html, current.url);
    if (direct) {
      const candidate: ScrapedStream = {
        url: direct,
        expiresAt: parseTokenExpiry(direct),
        pageOrigin,
        headers: extractHeaders(html),
      };
      if (/[?&]token=/i.test(direct) || current.depth > 0) return candidate;
      fallback ??= candidate;
    }

    if (current.depth < MAX_IFRAME_HOPS) {
      for (const iframeUrl of extractIframeUrls(html, current.url)) {
        if (!visited.has(iframeUrl)) {
          queue.push({ url: iframeUrl, referer: current.url, depth: current.depth + 1 });
        }
      }
    }
  }

  if (fallback) return fallback;
  throw new Error("No se encontró ninguna señal .m3u8 en la página de origen.");
}

/**
 * Raspa la página de origen y comprueba que el nodo devuelto realmente responda 200 #EXTM3U.
 * Si el balanceador asignó un nodo caído (como 12.ftlly.com) o bloqueado, reintenta
 * automáticamente hasta encontrar un nodo vivo.
 */
export async function scrapeValidStream(
  sourceUrl: string,
): Promise<{ scraped: ScrapedStream; manifestBody?: string; finalUrl?: string }> {
  let lastError = "La señal no respondió.";

  for (let attempt = 0; attempt < MAX_SCRAPE_ATTEMPTS; attempt++) {
    const scraped = await scrapeStream(sourceUrl);
    if (process.env.STREAM_SCRAPER_VALIDATE === "false") {
      return { scraped };
    }
    const referer = scraped.headers.referer ?? `${scraped.pageOrigin}/`;
    const first = await fetchManifestText(scraped.url, referer);
    if (first.ok) {
      return { scraped, manifestBody: first.body, finalUrl: first.finalUrl };
    }
    if (first.status !== 404 && first.status !== 410 && referer) {
      const retry = await fetchManifestText(scraped.url);
      if (retry.ok) {
        return { scraped, manifestBody: retry.body, finalUrl: retry.finalUrl };
      }
      lastError = retry.error;
    } else {
      lastError = first.error;
    }
  }

  throw new Error(lastError || "Ningún nodo del proveedor respondió a tiempo.");
}

async function loadSource(kind: StreamKind, id: string) {
  await ensureStreamSchema();
  const table = kind === "channel" ? channels : events;
  const [row] = await db.select().from(table).where(eq(table.id, id));
  if (!row) return null;
  return {
    id: row.id,
    sourceUrl: row.sourceUrl,
    streamUrl: row.streamUrl,
    lastResolvedAt: row.lastResolvedAt,
    resolvedExpiresAt: row.resolvedExpiresAt,
    resolveError: row.resolveError,
  };
}

/**
 * Resuelve una fuente comprobando que el nodo esté vivo y guarda el resultado.
 * Deduplica llamadas simultáneas sobre el mismo canal/evento.
 */
export async function resolveSource(kind: StreamKind, id: string): Promise<ResolveResult> {
  const cacheKey = `${kind}:${id}`;
  const running = inFlightResolves.get(cacheKey);
  if (running) return running;

  const promise = (async (): Promise<ResolveResult> => {
    try {
      const row = await loadSource(kind, id);
      if (!row?.sourceUrl) return { ok: false, error: "No hay URL de origen configurada." };
      const table = kind === "channel" ? channels : events;
      const now = new Date();
      try {
        const { scraped, manifestBody, finalUrl } = await scrapeValidStream(row.sourceUrl);
        await db.update(table).set({
          streamUrl: scraped.url,
          lastResolvedAt: now,
          resolvedExpiresAt: scraped.expiresAt,
          resolveError: null,
        }).where(eq(table.id, id));
        return {
          ok: true,
          url: scraped.url,
          expiresAt: scraped.expiresAt,
          manifestBody,
          finalUrl,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "No se pudo resolver la fuente.";
        await db.update(table).set({ resolveError: message }).where(eq(table.id, id)).catch(() => undefined);
        return { ok: false, error: message };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo acceder a la fuente.";
      return { ok: false, error: message };
    }
  })().finally(() => {
    inFlightResolves.delete(cacheKey);
  });

  inFlightResolves.set(cacheKey, promise);
  return promise;
}

function isDue(row: {
  streamUrl?: string | null;
  lastResolvedAt: Date | null;
  resolvedExpiresAt: Date | null;
}): boolean {
  const now = Date.now();
  if (!row.streamUrl || !row.lastResolvedAt) return true;
  if (row.resolvedExpiresAt && row.resolvedExpiresAt.getTime() < now + REFRESH_AHEAD_MS) return true;
  return now - row.lastResolvedAt.getTime() > STALE_MS;
}

/**
 * Garantiza al instante una señal viva para un canal o evento.
 * Si force=true o venció, raspa de inmediato un nodo que responda 200 #EXTM3U.
 */
export async function ensureFreshSource(
  kind: StreamKind,
  id: string,
  options: { force?: boolean } = {},
): Promise<string | null> {
  try {
    const row = await loadSource(kind, id);
    if (!row?.sourceUrl) return row?.streamUrl ?? null;

    let shouldResolve = Boolean(options.force) || isDue(row);
    const recentlyResolved =
      row.lastResolvedAt !== null && Date.now() - row.lastResolvedAt.getTime() < GRACE_ALIVE_MS;

    if (!shouldResolve && row.streamUrl && !recentlyResolved) {
      const alive = await isStreamAlive(row.streamUrl);
      if (!alive) shouldResolve = true;
    }

    if (shouldResolve) {
      const res = await resolveSource(kind, id);
      if (res.ok) return res.url;
    }

    return row.streamUrl ?? null;
  } catch {
    return null;
  }
}

/** Vuelve a resolver las fuentes que están cerca de caducar o llevan más de 2 minutos sin actualizar. */
export async function refreshDueSources(): Promise<void> {
  if (checking) return checking;
  if (Date.now() - lastCheckAt < CHECK_THROTTLE_MS) return;
  lastCheckAt = Date.now();
  checking = (async () => {
    try {
      await ensureStreamSchema();
      const [channelRows, eventRows] = await Promise.all([
        db.select().from(channels).where(and(eq(channels.isActive, true), isNotNull(channels.sourceUrl))),
        db.select().from(events).where(
          and(
            isNotNull(events.sourceUrl),
            or(eq(events.status, "upcoming"), eq(events.status, "live")),
          ),
        ),
      ]);
      const jobs: Array<[StreamKind, string]> = [
        ...channelRows.filter(isDue).map((row): [StreamKind, string] => ["channel", row.id]),
        ...eventRows.filter(isDue).map((row): [StreamKind, string] => ["event", row.id]),
      ].slice(0, MAX_PER_RUN);
      for (const [kind, id] of jobs) {
        await resolveSource(kind, id).catch(() => undefined);
      }
    } catch {
      // Un fallo al escanear nunca debe tumbar la página que lo pidió.
    }
  })().finally(() => {
    checking = null;
  });
  return checking;
}

// ─── Firma HMAC y reescritura de listas HLS para el proxy ────────────────────

const PROXY_TTL_SEC = 10 * 60; // 10 minutos por segmento/sublista firmada

function hmacTag(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export async function signProxyTarget(params: {
  userId: string;
  kind: StreamKind;
  id: string;
  targetUrl: string;
  referer?: string;
}): Promise<{ u: string; r: string; exp: number; sig: string }> {
  const secret = await getAuthSecret();
  const exp = Math.floor(Date.now() / 1000) + PROXY_TTL_SEC;
  const r = params.referer ?? "";
  const payload = `${params.userId}|${params.kind}|${params.id}|${params.targetUrl}|${r}|${exp}`;
  return {
    u: params.targetUrl,
    r,
    exp,
    sig: hmacTag(secret, payload),
  };
}

export async function verifyProxyTarget(params: {
  userId: string;
  kind: StreamKind;
  id: string;
  targetUrl: string;
  referer: string;
  exp: number;
  sig: string;
}): Promise<boolean> {
  if (!Number.isFinite(params.exp) || params.exp < Math.floor(Date.now() / 1000)) return false;
  const secret = await getAuthSecret();
  const payload = `${params.userId}|${params.kind}|${params.id}|${params.targetUrl}|${params.referer}|${params.exp}`;
  const expected = hmacTag(secret, payload);
  const a = Buffer.from(expected);
  const b = Buffer.from(params.sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Reescribe una URL absoluta o relativa a nuestro proxy HLS manteniendo firma por usuario. */
async function proxiedUri(
  part: "sub" | "seg",
  rawUri: string,
  baseUrl: string,
  ctx: { userId: string; kind: StreamKind; id: string; referer?: string; baseRoute?: string },
): Promise<string> {
  const resolved = safeAbsoluteUrl(rawUri, baseUrl);
  if (!resolved) return rawUri;
  const signed = await signProxyTarget({
    userId: ctx.userId,
    kind: ctx.kind,
    id: ctx.id,
    targetUrl: resolved,
    referer: ctx.referer,
  });
  const basePath = ctx.baseRoute ?? `/api/hls/${ctx.kind}/${ctx.id}`;
  const qs = new URLSearchParams({
    u: signed.u,
    exp: String(signed.exp),
    sig: signed.sig,
  });
  if (signed.r) qs.set("r", signed.r);
  return `${basePath}/${part}?${qs.toString()}`;
}

/**
 * Reescribe una lista .m3u8 (maestra o de segmentos) para que todo el tráfico
 * (sublistas, llaves AES, init maps y segmentos .ts) salga por la misma IP del
 * servidor que obtuvo el token.
 */
export async function rewritePlaylist(
  manifestBody: string,
  playlistUrl: string,
  ctx: { userId: string; kind: StreamKind; id: string; referer?: string; baseRoute?: string },
): Promise<string> {
  const lines = manifestBody.split(/\r?\n/);
  const output: string[] = [];
  let nextIsSubPlaylist = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      output.push(line);
      continue;
    }

    if (trimmed.startsWith("#")) {
      if (trimmed.startsWith("#EXT-X-STREAM-INF:")) {
        nextIsSubPlaylist = true;
        output.push(line);
        continue;
      }
      if (
        trimmed.startsWith("#EXT-X-KEY:") ||
        trimmed.startsWith("#EXT-X-MAP:") ||
        trimmed.startsWith("#EXT-X-MEDIA:") ||
        trimmed.startsWith("#EXT-X-I-FRAME-STREAM-INF:")
      ) {
        const uriMatch = /URI="([^"]+)"/.exec(line);
        if (uriMatch) {
          const part: "sub" | "seg" =
            trimmed.startsWith("#EXT-X-MEDIA:") || trimmed.startsWith("#EXT-X-I-FRAME-STREAM-INF:")
              ? "sub"
              : "seg";
          const rewritten = await proxiedUri(part, uriMatch[1], playlistUrl, ctx);
          output.push(line.replace(uriMatch[0], `URI="${rewritten}"`));
          continue;
        }
      }
      output.push(line);
      continue;
    }

    const isSub = nextIsSubPlaylist || isDirectHlsUrl(trimmed);
    nextIsSubPlaylist = false;
    output.push(await proxiedUri(isSub ? "sub" : "seg", trimmed, playlistUrl, ctx));
  }

  return output.join("\n");
}
