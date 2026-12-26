"use client";

import type Hls from "hls.js";
import { Play, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { recordWatchAction } from "@/actions/account";
import { Button } from "@/components/ui";

type Level = { index: number; label: string };
type Status = "idle" | "loading" | "ready" | "error";

const MAX_NETWORK_RETRIES = 5;

function levelLabel(height: number, bitrate: number) {
  const mbPerHour = Math.round((bitrate * 3600) / 8 / 1_000_000 / 10) * 10;
  const usage = mbPerHour >= 1000 ? `${(mbPerHour / 1000).toFixed(1)} GB` : `${mbPerHour} MB`;
  return `${height ? `${height}p` : "Calidad"}, unos ${usage} por hora`;
}

/**
 * Reproductor HLS. No baja nada (ni la librería) hasta que la persona toca "Ver",
 * empieza por la calidad más baja y sube sola si la conexión da.
 */
export function VideoPlayer({
  eventId,
  src,
  poster,
  title,
  dataSaver,
  ended,
}: {
  eventId?: string;
  src: string;
  poster: string | null;
  title: string;
  dataSaver: boolean;
  ended: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const player = useRef<Hls | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mounted = useRef(true);
  const [status, setStatus] = useState<Status>("idle");
  const [levels, setLevels] = useState<Level[]>([]);
  const [quality, setQuality] = useState(-1);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(retryTimer.current);
      player.current?.destroy();
      player.current = null;
    };
  }, []);

  useEffect(() => {
    if (player.current) player.current.autoLevelCapping = dataSaver ? 0 : -1;
  }, [dataSaver]);

  function fail() {
    clearTimeout(retryTimer.current);
    player.current?.destroy();
    player.current = null;
    setReconnecting(false);
    setStatus("error");
  }

  async function start() {
    const element = video.current;
    if (!element) return;
    setStatus("loading");
    setLevels([]);
    setQuality(-1);
    try {
      const { default: HlsPlayer } = await import("hls.js");
      if (!mounted.current) return;
      if (!HlsPlayer.isSupported()) {
        // iPhone viejos: el propio navegador entiende HLS y ajusta la calidad.
        element.src = src;
        element.load();
      } else {
        const hls = new HlsPlayer({
          startLevel: 0,
          capLevelToPlayerSize: true,
          abrEwmaDefaultEstimate: 300_000,
          maxBufferLength: 30,
          backBufferLength: 30,
        });
        player.current = hls;
        let networkRetries = 0;
        let mediaRecovered = false;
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
        hls.loadSource(src);
        hls.attachMedia(element);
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
            {reconnecting ? "Se cayó la conexión, reconectando…" : "Cargando la señal…"}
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
