"use client";

import type Hls from "hls.js";
import { Play, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { recordWatchAction } from "@/actions/account";
import { Button } from "@/components/ui";

type Level = { index: number; label: string };
type Status = "idle" | "loading" | "ready" | "error";
type Fresh = { url: string; expiresAt: string | null };

const MAX_NETWORK_RETRIES = 5;
/** Se pide una señal nueva dos minutos antes de que venza el token. */
const RENEW_MARGIN_MS = 2 * 60_000;
const MIN_RENEW_MS = 20_000;
const RETRY_RENEW_MS = 15_000;

function levelLabel(height: number, bitrate: number) {
  const mbPerHour = Math.round((bitrate * 3600) / 8 / 1_000_000 / 10) * 10;
  const usage = mbPerHour >= 1000 ? `${(mbPerHour / 1000).toFixed(1)} GB` : `${mbPerHour} MB`;
  return `${height ? `${height}p` : "Calidad"}, unos ${usage} por hora`;
}

/**
 * Reproductor HLS. No baja nada (ni la librería) hasta que la persona toca "Ver".
 * Si se le pasa refreshUrl, pide la señal vigente al servidor, la renueva antes de que
 * venza el token y la vuelve a pedir si el video falla, sin recargar la página.
 */
export function VideoPlayer({
  eventId,
  src,
  refreshUrl,
  poster,
  title,
  dataSaver,
  ended,
}: {
  eventId?: string;
  src: string;
  refreshUrl?: string;
  poster: string | null;
  title: string;
  dataSaver: boolean;
  ended: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const player = useRef<Hls | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const renewTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mounted = useRef(true);
  const currentSrc = useRef(src);
  const loadedUrl = useRef<string | null>(null);
  const inFlight = useRef<Promise<Fresh | null> | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [levels, setLevels] = useState<Level[]>([]);
  const [quality, setQuality] = useState(-1);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    currentSrc.current = src;
  }, [src]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(retryTimer.current);
      clearTimeout(renewTimer.current);
      player.current?.destroy();
      player.current = null;
    };
  }, []);

  useEffect(() => {
    if (player.current) player.current.autoLevelCapping = dataSaver ? 0 : -1;
  }, [dataSaver]);

  function fail() {
    clearTimeout(retryTimer.current);
    clearTimeout(renewTimer.current);
    player.current?.destroy();
    player.current = null;
    setReconnecting(false);
    setStatus("error");
  }

  /** Pide la señal vigente al servidor. Peticiones simultáneas comparten la misma llamada. */
  function fetchFresh(force = false): Promise<Fresh | null> {
    if (!refreshUrl) {
      return Promise.resolve(currentSrc.current ? { url: currentSrc.current, expiresAt: null } : null);
    }
    if (inFlight.current) return inFlight.current;
    const request = (async (): Promise<Fresh | null> => {
      try {
        const response = await fetch(`${refreshUrl}${force ? "?force=1" : ""}`, { cache: "no-store" });
        if (!response.ok) return null;
        const body = (await response.json()) as { url?: string; expiresAt?: string | null };
        if (!body.url) return null;
        currentSrc.current = body.url;
        return { url: body.url, expiresAt: body.expiresAt ?? null };
      } catch {
        return null;
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = request;
    return request;
  }

  /** Programa la siguiente renovación antes de que venza el token. */
  function scheduleRenew(expiresAt: string | null, after?: number) {
    clearTimeout(renewTimer.current);
    if (!refreshUrl || !player.current) return;
    const dueAt = expiresAt ? new Date(expiresAt).getTime() - RENEW_MARGIN_MS : Date.now() + 5 * 60_000;
    const delay = after ?? Math.max(MIN_RENEW_MS, dueAt - Date.now());
    renewTimer.current = setTimeout(async () => {
      const fresh = await fetchFresh();
      const instance = player.current;
      if (!mounted.current || !instance) return;
      if (fresh) {
        if (fresh.url !== loadedUrl.current) {
          loadedUrl.current = fresh.url;
          instance.loadSource(fresh.url);
        }
        scheduleRenew(fresh.expiresAt);
      } else {
        scheduleRenew(null, RETRY_RENEW_MS);
      }
    }, delay);
  }

  async function start() {
    const element = video.current;
    if (!element) return;
    setStatus("loading");
    setLevels([]);
    setQuality(-1);
    try {
      const fresh = await fetchFresh();
      const url = fresh?.url ?? currentSrc.current;
      if (!url) throw new Error("Sin señal");
      const { default: HlsPlayer } = await import("hls.js");
      if (!mounted.current) return;
      if (!HlsPlayer.isSupported()) {
        // iPhone viejos: el propio navegador entiende HLS. Si el enlace vence, se pide otro.
        element.src = url;
        element.load();
        element.onerror = async () => {
          const next = await fetchFresh(true);
          if (next && mounted.current) {
            element.src = next.url;
            element.load();
            element.play().catch(() => undefined);
          } else if (mounted.current) {
            fail();
          }
        };
      } else {
        const hls = new HlsPlayer({
          startLevel: 0,
          capLevelToPlayerSize: true,
          abrEwmaDefaultEstimate: 300_000,
          maxBufferLength: 30,
          backBufferLength: 30,
        });
        player.current = hls;
        loadedUrl.current = url;
        let networkRetries = 0;
        let mediaRecovered = false;
        let renewingOnError = false;
        hls.on(HlsPlayer.Events.MANIFEST_PARSED, (_, data) => {
          hls.autoLevelCapping = dataSaver ? 0 : -1;
          setLevels(data.levels.map((level, index) => ({ index, label: levelLabel(level.height, level.bitrate) })));
        });
        hls.on(HlsPlayer.Events.FRAG_LOADED, () => {
          networkRetries = 0;
          setReconnecting(false);
        });
        hls.on(HlsPlayer.Events.ERROR, (_, data) => {
          if (!data.fatal) return;
          if (renewingOnError) return;
          const code = data.response?.code ?? 0;
          const expired = code === 401 || code === 403 || code === 404 || code === 410;
          const stalled = data.type === HlsPlayer.ErrorTypes.NETWORK_ERROR && networkRetries >= 2;
          if (refreshUrl && (expired || stalled)) {
            // El token venció (o lo revocó el proveedor): se pide una señal nueva sin cortar la transmisión.
            renewingOnError = true;
            setReconnecting(true);
            void fetchFresh(true).then((next) => {
              renewingOnError = false;
              const instance = player.current;
              if (!mounted.current || !instance) return;
              if (next) {
                networkRetries = 0;
                setReconnecting(false);
                loadedUrl.current = next.url;
                instance.loadSource(next.url);
                scheduleRenew(next.expiresAt);
              } else {
                fail();
              }
            });
            return;
          }
          const canRetry = hls.levels.length > 0 && networkRetries < MAX_NETWORK_RETRIES;
          if (data.type === HlsPlayer.ErrorTypes.NETWORK_ERROR && canRetry) {
            networkRetries += 1;
            setReconnecting(true);
            retryTimer.current = setTimeout(() => hls.startLoad(), networkRetries * 2000);
          } else if (data.type === HlsPlayer.ErrorTypes.MEDIA_ERROR && !mediaRecovered) {
            mediaRecovered = true;
            hls.recoverMediaError();
          } else {
            fail();
          }
        });
        hls.loadSource(url);
        hls.attachMedia(element);
        scheduleRenew(fresh?.expiresAt ?? null);
      }
      // Si el navegador no deja arrancar solo, quedan los controles para tocar "play".
      element.play().catch(() => undefined);
      if (eventId) void recordWatchAction(eventId).catch(() => undefined);
    } catch {
      if (mounted.current) fail();
    }
  }

  return (
    <div>
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-ranura">
        <video
          ref={video}
          aria-label={title}
          className="size-full bg-black"
          controls={status === "loading" || status === "ready"}
          playsInline
          preload="none"
          onLoadedData={() => setStatus("ready")}
          onError={() => !player.current && status !== "idle" && fail()}
        />
        {(status === "idle" || status === "error") && (
          <div
            className="absolute inset-0 grid place-items-center bg-ranura bg-cover bg-center"
            style={poster ? { backgroundImage: `linear-gradient(rgb(6 13 24 / .5), rgb(6 13 24 / .5)), url("${encodeURI(poster)}")` } : undefined}
          >
            <div className="flex max-w-md flex-col items-center gap-3 px-6 text-center">
              {status === "error" && (
                <p role="alert" className="rounded bg-ranura/90 px-4 py-2 font-semibold">
                  {ended ? "Este evento ya terminó y no quedó repetición." : "La señal no carga. Puede ser tu conexión o que la transmisión se cayó."}
                </p>
              )}
              <Button type="button" onClick={start} className="min-h-13! rounded-full! px-7!">
                {status === "error" ? <RotateCw size={18} aria-hidden /> : <Play size={17} aria-hidden fill="currentColor" />}
                {status === "error" ? "Probar otra vez" : ended ? "Ver repetición" : "Ver transmisión"}
              </Button>
            </div>
          </div>
        )}
        {(status === "loading" || reconnecting) && (
          <p role="status" className="pointer-events-none absolute left-3 top-3 rounded bg-ranura/90 px-3 py-1.5 text-sm font-semibold">
            {reconnecting ? "Actualizando la señal…" : "Cargando la señal…"}
          </p>
        )}
      </div>
      {levels.length > 1 && status !== "error" && (
        <label className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold">
          Calidad
          <select
            className="campo !w-auto max-w-full"
            value={quality}
            onChange={(event) => {
              const level = Number(event.target.value);
              setQuality(level);
              if (player.current) player.current.nextLevel = level;
            }}
          >
            <option value={-1}>{dataSaver ? "La más baja (modo ahorro)" : "Automática"}</option>
            {levels.map((level) => (
              <option key={level.index} value={level.index}>{level.label}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
