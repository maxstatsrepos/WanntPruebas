"use client";

import type Hls from "hls.js";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/modal";
import { Button, Notice } from "@/components/ui";

type Result = { tone: "gold" | "ok" | "bad"; text: string };

const TIMEOUT_MS = 20_000;

/** Prueba el enlace o la fuente automática desde el navegador, igual que lo verá el público. */
export function StreamTester({
  url,
  sourceUrl,
  kind,
  streamId,
}: {
  url: string;
  sourceUrl?: string;
  kind?: "channel" | "event";
  streamId?: string;
}) {
  const [open, setOpen] = useState(false);
  const canTest = Boolean(url.trim() || sourceUrl?.trim());
  const probeUrl =
    kind && streamId && sourceUrl
      ? `/api/hls/${kind}/${streamId}/index.m3u8`
      : sourceUrl?.trim()
        ? `/api/hls/probe/index.m3u8?source=${encodeURIComponent(sourceUrl.trim())}`
        : url.trim();

  return (
    <>
      <Button type="button" variant="secondary" small disabled={!canTest} onClick={() => setOpen(true)}>Probar señal</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Probar señal">
        <Probe url={probeUrl} refreshKind={sourceUrl ? kind : undefined} refreshId={sourceUrl ? streamId : undefined} />
      </Modal>
    </>
  );
}

function Probe({
  url,
  refreshKind,
  refreshId,
}: {
  url: string;
  refreshKind?: "channel" | "event";
  refreshId?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const insecure = !url.startsWith("/") && !/^https:\/\//i.test(url);
  const [result, setResult] = useState<Result>(
    insecure
      ? { tone: "bad", text: "El enlace empieza con http://. Los navegadores lo bloquean en una web segura: pide a tu proveedor la versión https://." }
      : { tone: "gold", text: "Probando la señal…" },
  );

  useEffect(() => {
    const element = video.current;
    if (insecure || !element) return;
    let hls: Hls | null = null;
    let active = true;
    const finish = (next: Result) => {
      if (!active) return;
      clearTimeout(timer);
      setResult(next);
    };
    const timer = setTimeout(
      () => finish({ tone: "bad", text: "La señal no respondió en 20 segundos. Puede estar apagada o muy lenta." }),
      TIMEOUT_MS,
    );

    const prepare =
      refreshKind && refreshId
        ? fetch(`/api/stream?kind=${refreshKind}&id=${refreshId}&refresh=1`, { cache: "no-store" }).catch(() => null)
        : Promise.resolve();

    void Promise.all([prepare, import("hls.js")])
      .then(([, { default: HlsPlayer }]) => {
        if (!active) return;
        if (!HlsPlayer.isSupported()) {
          element.src = url;
          element.onloadeddata = () => finish({ tone: "ok", text: "La señal funciona." });
          element.onerror = () => finish({ tone: "bad", text: "Este navegador no pudo abrir la señal." });
          return;
        }
        hls = new HlsPlayer({ startLevel: 0, maxBufferLength: 6 });
        let live = false;
        hls.on(HlsPlayer.Events.LEVEL_LOADED, (_, data) => {
          live = data.details.live;
        });
        element.onloadeddata = () => {
          const qualities = hls?.levels.length ?? 1;
          finish({
            tone: "ok",
            text: `La señal funciona. ${live ? "Es en directo" : "Es una grabación, no un directo"} y trae ${
              qualities === 1 ? "una sola calidad" : `${qualities} calidades`
            }.`,
          });
        };
        hls.on(HlsPlayer.Events.ERROR, (_, data) => {
          if (!data.fatal) return;
          const code = data.response?.code ?? 0;
          let text = "El enlace responde, pero no es un video HLS que el navegador pueda abrir.";
          if (data.type === HlsPlayer.ErrorTypes.NETWORK_ERROR && data.details !== "manifestParsingError") {
            text =
              code >= 400
                ? `El servidor respondió con error ${code}. ${code === 401 || code === 403 ? "El enlace venció o no permite tu web." : "Revisa que el enlace esté completo y siga activo."}`
                : "No se pudo conectar. La señal está apagada o el servidor no permite verla desde otra web (CORS). Pídele a tu proveedor que autorice tu dominio.";
          }
          hls?.destroy();
          hls = null;
          finish({ tone: "bad", text });
        });
        hls.loadSource(url);
        hls.attachMedia(element);
        element.play().catch(() => undefined);
      })
      .catch(() => finish({ tone: "bad", text: "Se cortó la conexión. Prueba otra vez." }));

    return () => {
      active = false;
      clearTimeout(timer);
      hls?.destroy();
    };
  }, [url, insecure, refreshKind, refreshId]);

  return (
    <>
      <video ref={video} muted playsInline controls className="aspect-video w-full rounded-md bg-black" />
      <div role="status"><Notice tone={result.tone}>{result.text}</Notice></div>
      <p className="break-all text-sm text-polvo">{url}</p>
    </>
  );
}
