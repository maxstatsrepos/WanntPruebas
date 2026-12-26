"use client";

import { Laptop, TvMinimalPlay, X } from "lucide-react";
import { useState } from "react";

function Apple() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width="27" height="27" aria-hidden>
      <path d="M17.4 1c.12 1.39-.48 2.82-1.37 3.89-.87 1.05-2.3 1.88-3.67 1.76-.17-1.32.49-2.83 1.36-3.83C14.63 1.78 16.17 1.04 17.4 1ZM20.77 8.62c-.1.06-2.81 1.62-2.78 4.8.04 3.8 3.4 5.04 3.43 5.05-.03.1-.53 1.83-1.76 3.62-.99 1.44-2 2.86-3.61 2.89-1.58.03-2.09-.94-3.9-.94-1.79 0-2.37.9-3.85.97-1.55.06-2.73-1.55-3.72-2.98-2.01-2.92-3.55-8.24-1.49-11.83 1.02-1.78 2.87-2.91 4.87-2.94 1.51-.03 2.95 1.02 3.89 1.02.93 0 2.68-1.27 4.53-1.08.77.04 2.95.31 4.39 2.42Z" transform="translate(0 -1) scale(.98 .94)" />
    </svg>
  );
}

function Android() {
  return (
    <svg width="34" height="27" viewBox="0 0 36 26" fill="currentColor" aria-hidden>
      <path d="m6 2 4.25 7M30 2l-4.25 7" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path fillRule="evenodd" d="M.8 22.8C1.5 13.9 8.49 6.17 18 6.17s16.5 7.73 17.2 16.63ZM10.1 17.9a1.52 1.52 0 1 0 0-3.04 1.52 1.52 0 0 0 0 3.04Zm15.8 0a1.52 1.52 0 1 0 0-3.04 1.52 1.52 0 0 0 0 3.04Z" />
    </svg>
  );
}

const platforms = [
  { name: "Android", Icon: Android, help: "Abre WANNT en Chrome desde tu móvil o tableta Android. En el menú de Chrome puedes añadir un acceso a tu pantalla de inicio." },
  { name: "iOS", Icon: Apple, help: "Abre WANNT en Safari desde tu iPhone o iPad. Usa Compartir y elige «Añadir a pantalla de inicio» para tenerlo a mano." },
  { name: "Smart TV", Icon: TvMinimalPlay, help: "Entra desde un televisor con navegador compatible con video HLS o conecta tu computadora por HDMI. La reproducción depende del modelo." },
  { name: "Web", Icon: Laptop, help: "Entra con tu cuenta desde una computadora con Chrome, Edge, Firefox o Safari actualizado. No hace falta instalar nada." },
];

export function Devices() {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <section id="dispositivos" aria-label="Dispositivos compatibles" className="border-y border-white/[.075] bg-[#101017]">
      <div className="wannt-width flex flex-col items-center justify-center gap-3.5 py-[1.12rem] md:min-h-[5.25rem] md:flex-row md:gap-6 lg:gap-12 xl:gap-16">
        <h2 className="text-[.7rem] font-[620] tracking-[.15em] text-[#a3a2b3] uppercase md:text-xs">Disponible en</h2>
        <div className="flex w-full items-center justify-around md:w-auto md:divide-x md:divide-white/[.15]">
          {platforms.map(({ name, Icon }, i) => (
            <div className="px-0 first:pl-0 last:pr-0 md:px-6 lg:px-10 xl:px-14" key={name}>
              <button type="button" aria-expanded={selected === i} aria-label={`Cómo ver en ${name}`} aria-controls="device-info"
                className="flex min-h-10 flex-col items-center gap-1.5 text-[.81rem] font-[620] tracking-[-.025em] text-[#e6e5ee] transition-colors hover:text-numero aria-expanded:text-numero sm:flex-row sm:gap-2.5 sm:text-[1.04rem] lg:text-[1.2rem]"
                onClick={() => setSelected(selected === i ? null : i)}>
                <Icon size={30} strokeWidth={1.75} aria-hidden /> {name}
              </button>
            </div>
          ))}
        </div>
      </div>
      <div id="device-info" aria-live="polite">
        {selected !== null && (
          <div className="wannt-width flex max-w-3xl items-center justify-between gap-4 border-t border-raya py-4">
            <p className="text-sm leading-relaxed text-polvo"><strong className="text-white">{platforms[selected].name}.</strong> {platforms[selected].help}</p>
            <button type="button" onClick={() => setSelected(null)} className="grid size-10 shrink-0 place-items-center rounded-full bg-white/[.055]" aria-label="Cerrar instrucciones"><X size={18} /></button>
          </div>
        )}
      </div>
    </section>
  );
}
