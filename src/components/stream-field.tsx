"use client";

import { useState } from "react";
import { Field } from "@/components/form";
import { StreamTester } from "@/components/stream-tester";

export function StreamField({
  defaultValue,
  required = false,
  sourceDefault = "",
}: {
  defaultValue: string;
  required?: boolean;
  sourceDefault?: string;
}) {
  const [url, setUrl] = useState(defaultValue);
  const [source, setSource] = useState(sourceDefault);
  return (
    <div className="flex flex-col items-start gap-3">
      <Field
        label="Enlace m3u8"
        name="streamUrl"
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="https://…/master.m3u8"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        hint={
          required
            ? "Pega el enlace HTTPS de una señal HLS y comprueba que se reproduce. Si usas una URL de origen abajo, déjalo vacío y se rellena solo."
            : "Tiene que empezar con https://. Si todavía no lo tienes, déjalo vacío y ponlo después."
        }
        className="w-full"
      />
      <StreamTester url={url.trim()} sourceUrl={source.trim() || undefined} />
      <Field
        label="URL de origen (se actualiza sola)"
        name="sourceUrl"
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="https://tvf90.com/online.php?stream=espn2"
        value={source}
        onChange={(event) => setSource(event.target.value)}
        hint="Página que genera la señal. Al guardar, el sistema extrae el .m3u8 vigente y lo vuelve a buscar antes de que el token caduque. Si la dejas vacía se usa el enlace fijo."
        className="w-full"
      />
    </div>
  );
}
