"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Field } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { uploadImage } from "@/lib/upload-client";

function UploadButton({
  label,
  fields,
  onUploaded,
}: {
  label: string;
  fields: Record<string, string>;
  onUploaded: (url: string) => void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="flex flex-col items-start gap-2">
      <input
        id={id}
        type="file"
        accept="image/*"
        disabled={busy}
        className="peer sr-only"
        onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          setBusy(true);
          setError("");
          try {
            onUploaded(await uploadImage(file, fields));
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "No se pudo subir la imagen.");
          } finally {
            setBusy(false);
            input.value = "";
          }
        }}
      />
      <label
        htmlFor={id}
        className={`${buttonClass("secondary", true)} cursor-pointer peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-numero`}
      >
        {busy ? "Subiendo la imagen…" : label}
      </label>
      <p role="status" className="text-sm font-semibold text-aviso empty:hidden">{error}</p>
    </div>
  );
}

export function ProofUpload({ subscriptionId, proofUrl }: { subscriptionId: string; proofUrl: string | null }) {
  const router = useRouter();
  const [url, setUrl] = useState(proofUrl);
  return (
    <div className="flex flex-col items-start gap-3">
      {url && (
        <p className="text-sm font-semibold text-cesped">
          Ya tenemos tu captura.{" "}
          <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-4">Verla</a>
        </p>
      )}
      <UploadButton
        label={url ? "Cambiar la captura" : "Subir captura del comprobante"}
        fields={{ kind: "proof", subscriptionId }}
        onUploaded={(next) => {
          setUrl(next);
          router.refresh();
        }}
      />
    </div>
  );
}

export function ThumbnailField({ defaultValue }: { defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div className="flex flex-col gap-3">
      <Field
        label="Portada"
        name="thumbnail"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="https://…"
        hint="Pega un enlace o sube una imagen. Si la dejas vacía se usa el cartel del deporte."
      />
      <UploadButton label="Subir imagen" fields={{ kind: "thumbnail" }} onUploaded={setValue} />
    </div>
  );
}
