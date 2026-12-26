import { asc, desc, eq } from "drizzle-orm";
import { reviewPaymentAction } from "@/actions/admin";
import { AdminFilters } from "@/components/admin-filters";
import { ActionForm, SubmitButton } from "@/components/form";
import { Badge, Empty, Wrap } from "@/components/ui";
import { db } from "@/db";
import { payments, paymentStatusEnum, subscriptions, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PAYMENT_METHOD, PAYMENT_STATUS } from "@/lib/labels";
import { subscriptionCode } from "@/lib/whatsapp";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PaymentsPage({ searchParams }: Props) {
  await requireAdmin();
  const { estado = "pending" } = await searchParams;
  const status = paymentStatusEnum.enumValues.find((value) => value === estado);
  const items = await db
    .select({ payment: payments, userName: users.name, subscriptionStatus: subscriptions.status })
    .from(payments)
    .innerJoin(users, eq(users.id, payments.userId))
    .innerJoin(subscriptions, eq(subscriptions.id, payments.subscriptionId))
    .where(status ? eq(payments.status, status) : undefined)
    .orderBy(status === "pending" ? asc(payments.submittedAt) : desc(payments.submittedAt))
    .limit(100);

  return (
    <Wrap>
      <h1 className="text-3xl">Pagos</h1>
      <p className="mt-3 max-w-prose text-polvo">
        Verificar un pago no activa la cuenta: eso se hace en Suscripciones. Si lo rechazas, el usuario puede mandar otro comprobante.
      </p>
      <AdminFilters
        status={status ?? "todos"}
        options={[["pending", "Por verificar"], ["verified", "Verificados"], ["rejected", "Rechazados"], ["todos", "Todos"]]}
      />
      {items.length === 0 ? (
        <div className="mt-6"><Empty>No hay pagos en este estado.</Empty></div>
      ) : (
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {items.map(({ payment, userName, subscriptionStatus }) => (
            <li key={payment.id} className="flex gap-4 rounded-md bg-tablero p-4">
              {payment.proofUrl ? (
                <a href={payment.proofUrl} target="_blank" rel="noreferrer" className="h-32 w-24 shrink-0 overflow-hidden rounded bg-ranura">
                  {/* Privada: se pide con la sesión del admin, sin pasar por el optimizador. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={payment.proofUrl} alt={`Comprobante de ${userName}`} loading="lazy" className="size-full object-cover" />
                </a>
              ) : (
                <p className="grid h-32 w-24 shrink-0 place-items-center rounded bg-ranura p-2 text-center text-sm text-polvo">Sin captura en la web</p>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-display text-xl font-bold leading-none">{formatMoney(payment.amount, payment.currency)}</p>
                <p className="mt-2 break-words font-semibold">{userName}</p>
                <p className="mb-3 text-sm text-polvo">
                  {PAYMENT_METHOD[payment.method]}, código {subscriptionCode(payment.subscriptionId)}, {formatDateTime(payment.submittedAt)}
                </p>
                <Badge tone={PAYMENT_STATUS[payment.status].tone}>{PAYMENT_STATUS[payment.status].text}</Badge>
                {subscriptionStatus === "pending" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {payment.status !== "verified" && <Review id={payment.id} status="verified" label="Verificar" />}
                    {payment.status !== "rejected" && <Review id={payment.id} status="rejected" label="Rechazar" />}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Wrap>
  );
}

function Review({ id, status, label }: { id: string; status: "verified" | "rejected"; label: string }) {
  return (
    <ActionForm action={reviewPaymentAction} className="flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton small variant={status === "verified" ? "primary" : "danger"}>{label}</SubmitButton>
    </ActionForm>
  );
}
