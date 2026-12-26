import { and, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { db } from "@/db";
import { channels, events } from "@/db/schema";

/**
 * Resolvedor de fuentes de stream.
 *
 * Las páginas de origen (p. ej. https://tvf90.com/online.php?stream=espn2) no
 * sirven el .m3u8 directamente: incrusta otro reproductor que incrusta el
 * reproductor final con la URL vigente y un token que caduca. Este módulo
 * sigue esa cadena, extrae la URL actual, comprueba que la lista de
 * reproducción responde y guarda el resultado en el canal/evento. Cuando el
 * token está a punto de caducar, se vuelve a resolver automáticamente.
 */

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const FETCH_TIMEOUT_MS = 15_000;
const REFRESH_AHEAD_MS = 15 * 60_000;
const STALE_MS = 45 * 60_000;
const CHECK_THROTTLE_MS = 60_000;
const MAX_PER_RUN = 10;

export type StreamKind = "channel" | "event";

export type ScrapedStream = {
  url: string;
  expiresAt: Date | null;
  /** Cabeceras que la página de origen pedía usar (referer, cookie…). */
  headers: Record<string, string>;
};

export type ResolveResult =
  | { ok: true; url: string; expiresAt: Date | null }
  | { ok: false; error: string };

let lastCheckAt = 0;
let checking: Promise<void> | null = null;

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
    throw new Error("No se pudo comprobar el origen.");
  }
  return url;
}

async function fetchText(url: string, referer?: string): Promise<string> {
  await assertPublicHttps(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "es,es-ES;q=0.9,en;q=0.7",
        ...(referer ? { Referer: referer } : {}),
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

function absoluteUrl(value: string, base: string): string {
  return new URL(value.replace(/&amp;/g, "&"), base).toString();
}

function extractIframeSrc(html: string, base: string): string | null {
  const match = /<iframe[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(html);
  if (!match) return null;
  const src = match[1].trim();
  return src && !src.startsWith("data:") ? absoluteUrl(src, base) : null;
}

function extractM3u8(html: string, base: string): string | null {
  const found = new Set<string>();
  for (const match of html.matchAll(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/gi)) found.add(match[0]);
  for (const match of html.matchAll(/(?<![:\w/.-])\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/g)) found.add(match[0]);
  const candidates = [...found].map((raw) => absoluteUrl(raw, base));
  if (candidates.length === 0) return null;
  // El token es la marca de la señal vigente; se prefiere siempre.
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

/** El token suele ser `…-<expiración>-<emisión>` en segundos unix. */
export function parseTokenExpiry(url: string): Date | null {
  const token = /[?&]token=([^&"'\s]+)/i.exec(url)?.[1];
  if (!token) return null;
  const parts = token.split("-").filter(Boolean);
  for (const part of parts) {
    if (/^\d{10}$/.test(part)) {
      const date = new Date(Number(part) * 1000);
      if (date.getTime() > Date.now()) return date;
    }
  }
  return null;
}

async function validateManifest(url: string): Promise<boolean> {
  if (process.env.STREAM_SCRAPER_VALIDATE === "false") return true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/vnd.apple.mpegurl" },
    });
    if (!response.ok) return false;
    const body = await response.text();
    return body.includes("#EXTM3U");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Lee la página de origen y devuelve la URL .m3u8 vigente.
 * Sigue la cadena de iframes: online.php → reproductor intermedio → .m3u8.
 */
export async function scrapeStream(sourceUrl: string): Promise<ScrapedStream> {
  const start = await assertPublicHttps(sourceUrl);
  const first = await fetchText(start.toString());
  const direct = extractM3u8(first, start.toString());
  const iframe = extractIframeSrc(first, start.toString());

  if (iframe && iframe !== start.toString()) {
    try {
      const second = await fetchText(iframe, start.toString());
      const found = extractM3u8(second, iframe);
      if (found) return { url: found, expiresAt: parseTokenExpiry(found), headers: extractHeaders(second) };
    } catch {
      // Si el segundo salto falla, se intenta con lo que haya en la primera página.
    }
  }
  if (direct) return { url: direct, expiresAt: parseTokenExpiry(direct), headers: extractHeaders(first) };
  throw new Error("No se encontró ninguna señal .m3u8 en la página de origen.");
}

async function loadSource(kind: StreamKind, id: string) {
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

/** Resuelve una fuente y actualiza el destino. Si falla, conserva la URL anterior. */
export async function resolveSource(kind: StreamKind, id: string): Promise<ResolveResult> {
  const row = await loadSource(kind, id);
  if (!row?.sourceUrl) return { ok: false, error: "No hay URL de origen configurada." };
  const table = kind === "channel" ? channels : events;
  const now = new Date();
  try {
    const scraped = await scrapeStream(row.sourceUrl);
    if (!(await validateManifest(scraped.url))) {
      throw new Error("La URL encontrada no respondió como lista de reproducción HLS.");
    }
    await db.update(table).set({
      streamUrl: scraped.url,
      lastResolvedAt: now,
      resolvedExpiresAt: scraped.expiresAt,
      resolveError: null,
    }).where(eq(table.id, id));
    return { ok: true, url: scraped.url, expiresAt: scraped.expiresAt };
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo resolver la fuente.";
    await db.update(table).set({ resolveError: message }).where(eq(table.id, id));
    return { ok: false, error: message };
  }
}

function isDue(row: {
  lastResolvedAt: Date | null;
  resolvedExpiresAt: Date | null;
}): boolean {
  const now = Date.now();
  if (!row.lastResolvedAt) return true;
  if (row.resolvedExpiresAt && row.resolvedExpiresAt.getTime() < now + REFRESH_AHEAD_MS) return true;
  return now - row.lastResolvedAt.getTime() > STALE_MS;
}

/** Vuelve a resolver las fuentes que están cerca de caducar o llevan mucho sin actualizar. */
export async function refreshDueSources(): Promise<void> {
  if (checking) return checking;
  if (Date.now() - lastCheckAt < CHECK_THROTTLE_MS) return;
  lastCheckAt = Date.now();
  checking = (async () => {
    try {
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
