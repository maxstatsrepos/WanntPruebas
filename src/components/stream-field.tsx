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
        type="url"
        inputMode="url"
        placeholder="https://…/master.m3u8"
        required={required && !source.trim()}
        value={url}
        onChange={(event) => setUrl(event.target.value.trim())}
        hint={required ? "Pega el enlace HTTPS de una señal HLS y comprueba que se reproduce. Si usas una URL de origen, este campo se rellena solo." : "Tiene que empezar con https://. Si todavía no lo tienes, déjalo vacío y ponlo después."}
        className="w-full"
      />
      <StreamTester url={url} />
      <Field
        label="URL de origen (se actualiza sola)"
        name="sourceUrl"
        type="url"
        inputMode="url"
        placeholder="https://tvf90.com/online.php?stream=espn2"
        value={source}
        onChange={(event) => setSource(event.target.value.trim())}
        hint="Página que genera la señal. Al guardar, el sistema extrae el .m3u8 vigente y lo vuelve a buscar antes de que el token caduque. Si la dejas vacía se usa el enlace fijo."
        className="w-full"
      />
    </div>
  );
}
