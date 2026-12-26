import { and, eq, isNotNull, or } from "drizzle-orm";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { db, ensureStreamSchema } from "@/db";
import { channels, events } from "@/db/schema";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 8_000;
const MANIFEST_TIMEOUT_MS = 3_000;
const MAX_IFRAME_HOPS = 3;

/**
 * Los enlaces obtenidos por web scraping (p. ej. ftlly.com de tvf90.com)
 * caducan rápidamente (a menudo en 5-10 minutos) aunque el token
 * contenga un timestamp mayor. Por eso el tiempo máximo de frescura
 * debe ser corto (2.5 minutos) y el chequeo debe renovarlo antes de vencer.
 */
const MAX_TOKEN_TTL_MS = 150_000; // 2.5 minutos
const STALE_MS = 120_000; // 2 minutos: si pasó este tiempo, se considera vencido
const REFRESH_AHEAD_MS = 30_000; // 30 segundos antes de expirar
const CHECK_THROTTLE_MS = 15_000; // Mínimo 15s entre barridos globales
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
  | { ok: true; url: string; expiresAt: Date }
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

async function assertPublicHttps(raw: string): Promise<URL> {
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
 * Calcula la expiración del enlace.
 * Los CDNs rotan tokens en pocos minutos; aunque el token diga 5 horas,
 * acotamos el vencimiento a un máximo de 2.5 minutos para garantizar
 * que el sistema intercambie el enlace antes de que la señal caiga.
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

/**
 * Comprueba de forma ultrarrápida (máx 2.5s) si una URL .m3u8 sigue viva.
 * Si el CDN devolvió 403 o 404, sabemos de inmediato que el token caducó.
 */
export async function isStreamAlive(url: string, referer?: string): Promise<boolean> {
  if (!url) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MANIFEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/vnd.apple.mpegurl,application/x-mpegURL,*/*",
        ...(referer ? { Referer: referer } : {}),
      },
    });
    clearTimeout(timer);
    return response.status === 200;
  } catch {
    clearTimeout(timer);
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
 * Resuelve una fuente y actualiza la URL en la base de datos.
 * Deduplica llamadas simultáneas sobre el mismo canal/evento para evitar sobrecargar el origen.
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
        const scraped = await scrapeStream(row.sourceUrl);
        // Guardamos de inmediato la señal recién extraída de la fuente.
        await db.update(table).set({
          streamUrl: scraped.url,
          lastResolvedAt: now,
          resolvedExpiresAt: scraped.expiresAt,
          resolveError: null,
        }).where(eq(table.id, id));
        return { ok: true, url: scraped.url, expiresAt: scraped.expiresAt };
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
  // Si falta menos de 30 segundos para expirar:
  if (row.resolvedExpiresAt && row.resolvedExpiresAt.getTime() < now + REFRESH_AHEAD_MS) return true;
  // Si pasaron más de STALE_MS (2 minutos) desde la última resolución:
  return now - row.lastResolvedAt.getTime() > STALE_MS;
}

/**
 * Garantiza al instante la señal de un canal o evento.
 * Si el enlace expiró por tiempo O si el servidor CDN devuelve 403/404,
 * vuelve a raspar inmediatamente la URL de origen para intercambiarla por la vigente.
 */
export async function ensureFreshSource(
  kind: StreamKind,
  id: string,
  options: { force?: boolean } = {},
): Promise<string | null> {
  try {
    const row = await loadSource(kind, id);
    if (!row?.sourceUrl) return row?.streamUrl ?? null;

    let shouldResolve = options.force || isDue(row);

    // Si según el tiempo aún no le tocaba pero tiene un streamUrl,
    // comprobamos con una petición rápida si sigue respondiendo 200:
    if (!shouldResolve && row.streamUrl) {
      const alive = await isStreamAlive(row.streamUrl);
      if (!alive) {
        shouldResolve = true;
      }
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
