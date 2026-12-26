"use client";

import { useState } from "react";
import { Field } from "@/components/form";
import { StreamTester } from "@/components/stream-tester";

export function StreamField({ defaultValue, required = false }: { defaultValue: string; required?: boolean }) {
  const [url, setUrl] = useState(defaultValue);
  return (
    <div className="flex flex-col items-start gap-3">
      <Field
        label="Enlace m3u8"
        name="streamUrl"
        type="url"
        inputMode="url"
        placeholder="https://…/master.m3u8"
        required={required}
        value={url}
        onChange={(event) => setUrl(event.target.value.trim())}
        hint={required ? "Pega el enlace HTTPS de una señal HLS y comprueba que se reproduce." : "Tiene que empezar con https://. Si todavía no lo tienes, déjalo vacío y ponlo después."}
        className="w-full"
      />
      <StreamTester url={url} />
    </div>
  );
}
