import { approveAction, rejectAction, revokeAction } from "@/actions/admin";
import { ConfirmAction, TextArea } from "@/components/form";
import { Badge, buttonClass } from "@/components/ui";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { PAYMENT_METHOD, PAYMENT_STATUS, SUBSCRIPTION_STATUS } from "@/lib/labels";
import { subscriptionCode, whatsappLink } from "@/lib/whatsapp";
import type { AdminSubscription } from "@/lib/admin-queries";

export function AdminSubscriptionList({ items }: { items: AdminSubscription[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => {
        const status = SUBSCRIPTION_STATUS[item.status];
        const payment = PAYMENT_STATUS[item.paymentStatus];
        return (
          <li key={item.id} className="grid gap-4 rounded-md bg-tablero p-4 lg:grid-cols-[1fr_auto] lg:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-lg font-bold text-numero">{subscriptionCode(item.id)}</span>
                <Badge tone={status.tone}>{status.text}</Badge>
                {item.status === "pending" && item.paymentStatus !== "pending" && (
                  <Badge tone={payment.tone}>Pago {payment.text.toLowerCase()}</Badge>
                )}
              </div>
              <p className="mt-2 break-words font-semibold">
                {item.userName} <span className="font-normal text-polvo">{item.userEmail}</span>
              </p>
              <p className="mt-1 text-sm text-polvo">
                {item.planName}, {formatMoney(item.amount, item.currency)} por {PAYMENT_METHOD[item.method]}
              </p>
              <p className="mt-1 text-sm text-polvo">Pedida el {formatDateTime(item.createdAt)}</p>
              {item.startedAt && item.expiresAt && (
                <p className="mt-1 text-sm text-polvo">Del {formatDate(item.startedAt)} al {formatDate(item.expiresAt)}</p>
              )}
              {item.notes && <p className="mt-1 text-sm">Nota: {item.notes}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {item.proofUrl && (
                <a href={item.proofUrl} target="_blank" rel="noreferrer" className={buttonClass("secondary", true)}>Ver comprobante</a>
              )}
              {item.userWhatsapp && (
                <a
                  href={whatsappLink(item.userWhatsapp, `Hola ${item.userName}, te escribo de WANNT by Agobe por tu suscripción ${subscriptionCode(item.id)}.`)}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClass("secondary", true)}
                >
                  WhatsApp
                </a>
              )}
              {item.status === "pending" && (
                <>
                  <ConfirmAction action={rejectAction} trigger="Rechazar" title="Rechazar solicitud" confirm="Rechazar" variant="danger">
                    <input type="hidden" name="id" value={item.id} />
                    <TextArea label="Motivo" name="notes" maxLength={500} hint={`${item.userName} lo va a leer en su cuenta.`} required />
                  </ConfirmAction>
                  <ConfirmAction action={approveAction} trigger="Aprobar" title="Activar suscripción" confirm={`Activar ${item.durationDays} días`} variant="primary">
                    <input type="hidden" name="id" value={item.id} />
                    <p>
                      Confirma que recibiste <strong>{formatMoney(item.amount, item.currency)}</strong> de {item.userName}.
                      {!item.proofUrl && " No subió captura a la web, así que revisa tu WhatsApp."}
                    </p>
                    <TextArea label="Nota interna (opcional)" name="notes" maxLength={500} rows={2} />
                  </ConfirmAction>
                </>
              )}
              {item.status === "active" && (
                <ConfirmAction action={revokeAction} trigger="Dar de baja" title="Dar de baja" confirm="Quitar acceso" variant="danger">
                  <input type="hidden" name="id" value={item.id} />
                  <p>{item.userName} pierde los días que le queden de esta suscripción. No se puede deshacer.</p>
                </ConfirmAction>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
