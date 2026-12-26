"use client";

import { useState, useTransition } from "react";
import { chooseMethodAction } from "@/actions/subscription";
import { ProofUpload } from "@/components/image-upload";
import { Button, Notice, buttonClass } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { proofMessage, subscriptionCode, whatsappLink } from "@/lib/whatsapp";
import type { PaymentMethod, PaymentMethodConfig } from "@/types";

type Props = {
  subscriptionId: string;
  userName: string;
  email: string;
  plan: { name: string; priceCup: number; priceUsd: number };
  methods: PaymentMethodConfig[];
  initialMethod: PaymentMethod;
  whatsappNumber: string;
  proofUrl: string | null;
};

export function PaymentInstructions({
  subscriptionId,
  userName,
  email,
  plan,
  methods,
  initialMethod,
  whatsappNumber,
  proofUrl,
}: Props) {
  const [selected, setSelected] = useState(initialMethod);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [saving, startSaving] = useTransition();
  const method = methods.find((item) => item.method === selected);

  if (methods.length === 0) {
    return <Notice tone="bad">Ahora mismo no hay vías de pago disponibles. Vuelve a intentarlo más tarde.</Notice>;
  }
  const amount = method ? formatMoney(method.currency === "USD" ? plan.priceUsd : plan.priceCup, method.currency) : "";

  function choose(next: PaymentMethod) {
    const previous = selected;
    setSelected(next);
    setCopied(false);
    setCopyError(false);
    setError("");
    startSaving(async () => {
      const data = new FormData();
      data.set("subscriptionId", subscriptionId);
      data.set("method", next);
      try {
        const result = await chooseMethodAction({}, data);
        if (result.ok) return;
        setError(result.message ?? "No se pudo cambiar la vía de pago.");
      } catch {
        setError("Se cortó la conexión. Elige la vía de pago otra vez.");
      }
      setSelected(previous);
    });
  }

  return (
    <ol className="flex flex-col gap-10">
      <li>
        <h2 className="text-xl">1. Elige cómo vas a pagar</h2>
        <fieldset disabled={saving} className="mt-4 grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Vía de pago</legend>
          {methods.map((item) => (
            <label
              key={item.method}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-raya bg-tablero px-4 py-3 has-checked:border-numero"
            >
              <input
                type="radio"
                name="method"
                className="size-5 accent-numero"
                checked={item.method === selected}
                onChange={() => choose(item.method)}
              />
              <span className="font-semibold">{item.label}</span>
              <span className="ml-auto text-sm text-polvo">en {item.currency}</span>
            </label>
          ))}
        </fieldset>
        <p role="status" className="mt-2 text-sm font-semibold text-aviso empty:hidden">{error}</p>
      </li>

      {!method ? (
        <li><Notice>La vía de pago anterior ya no está disponible. Elige otra para continuar.</Notice></li>
      ) : saving ? (
        <li role="status"><Notice>Actualizando los datos de pago…</Notice></li>
      ) : (
        <>
          <li>
            <h2 className="text-xl">2. Paga {amount}</h2>
            <div className="mt-4 rounded-xl bg-tablero p-4 sm:p-5">
              <p className="whitespace-pre-line break-words text-lg leading-relaxed">{method.details}</p>
              <Button
                type="button"
                variant="secondary"
                small
                className="mt-4"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(method.details);
                    setCopied(true);
                    setCopyError(false);
                  } catch {
                    setCopyError(true);
                  }
                }}
              >
                {copied ? "Copiado" : "Copiar datos"}
              </Button>
              {copyError && <p role="status" className="mt-2 text-sm text-polvo">Tu navegador no permitió copiar. Selecciona el texto y cópialo a mano.</p>}
            </div>
          </li>

          <li>
            <h2 className="text-xl">3. Manda el comprobante</h2>
            <p className="mt-3 max-w-prose text-polvo">
              El mensaje ya va escrito con tu código <strong className="text-numero">{subscriptionCode(subscriptionId)}</strong>.
              Solo adjunta la captura del pago y envíalo.
            </p>
            <div className="mt-4 flex flex-col items-start gap-6">
              {whatsappNumber ? (
                <a
                  className={buttonClass()}
                  target="_blank"
                  rel="noreferrer"
                  href={whatsappLink(
                    whatsappNumber,
                    proofMessage({ userName, email, subscriptionId, planName: plan.name, amount, method: method.label }),
                  )}
                >
                  Enviar comprobante por WhatsApp
                </a>
              ) : (
                <Notice>Todavía no hay un WhatsApp configurado. Por ahora sube la captura aquí abajo.</Notice>
              )}
              <div>
                <p className="mb-3 text-sm text-polvo">Si quieres, sube también la captura aquí. Así la revisamos más fácil.</p>
                <ProofUpload subscriptionId={subscriptionId} proofUrl={proofUrl} />
              </div>
            </div>
          </li>
        </>
      )}
    </ol>
  );
}
