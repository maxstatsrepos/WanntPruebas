import { AdminFilters } from "@/components/admin-filters";
import { AdminSubscriptionList } from "@/components/admin-subscriptions";
import { Empty, Wrap } from "@/components/ui";
import { subscriptionStatusEnum } from "@/db/schema";
import { listSubscriptions } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { expireOverdue } from "@/lib/subscriptions";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SubscriptionsPage({ searchParams }: Props) {
  await requireAdmin();
  await expireOverdue();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const selected = typeof params.estado === "string" ? params.estado : "pending";
  const status = subscriptionStatusEnum.enumValues.find((value) => value === selected);
  const items = await listSubscriptions({ status, query });
  return (
    <Wrap>
      <h1 className="text-3xl">Suscripciones</h1>
      <AdminFilters
        query={query}
        placeholder="Código, nombre o correo"
        status={status ?? "todas"}
        options={[
          ["pending", "Pendientes"],
          ["active", "Activas"],
          ["expired", "Vencidas"],
          ["rejected", "Rechazadas"],
          ["todas", "Todas"],
        ]}
      />
      <div className="mt-6">
        {items.length > 0 ? (
          <AdminSubscriptionList items={items} />
        ) : (
          <Empty>{query ? "Nada coincide con esa búsqueda. Prueba con el estado “Todas”." : "No hay suscripciones en este estado."}</Empty>
        )}
      </div>
    </Wrap>
  );
}
