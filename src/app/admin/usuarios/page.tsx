import { and, desc, eq, gt, ilike, max, or } from "drizzle-orm";
import Link from "next/link";
import { resetPasswordAction } from "@/actions/admin";
import { AdminFilters } from "@/components/admin-filters";
import { ConfirmAction } from "@/components/form";
import { Badge, Empty, Wrap } from "@/components/ui";
import { db } from "@/db";
import { subscriptions, users } from "@/db/schema";
import { likePattern } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { ROLE } from "@/lib/labels";
import { whatsappLink } from "@/lib/whatsapp";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function UsersPage({ searchParams }: Props) {
  await requireAdmin();
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const pattern = likePattern(query);
  const items = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      whatsapp: users.whatsappNumber,
      createdAt: users.createdAt,
      premiumUntil: max(subscriptions.expiresAt),
    })
    .from(users)
    .leftJoin(
      subscriptions,
      and(
        eq(subscriptions.userId, users.id),
        eq(subscriptions.status, "active"),
        gt(subscriptions.expiresAt, new Date()),
      ),
    )
    .where(query ? or(ilike(users.name, pattern), ilike(users.email, pattern), ilike(users.whatsappNumber, pattern)) : undefined)
    .groupBy(users.id)
    .orderBy(desc(users.createdAt))
    .limit(100);

  return (
    <Wrap>
      <h1 className="text-3xl">Usuarios</h1>
      <AdminFilters query={query} placeholder="Nombre, correo o WhatsApp" />
      {items.length === 0 ? (
        <div className="mt-6"><Empty>Nadie coincide con esa búsqueda.</Empty></div>
      ) : (
        <ul className="mt-6 divide-y divide-raya">
          {items.map((item) => {
            const role = ROLE[item.role === "admin" ? "admin" : item.premiumUntil ? "premium" : "user"];
            return (
              <li key={item.id} className="grid gap-3 py-4 md:grid-cols-[1fr_auto] md:items-center">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 break-words font-semibold">
                    {item.name} <Badge tone={role.tone}>{role.text}</Badge>
                  </p>
                  <p className="mt-1 break-words text-sm text-polvo">
                    {item.email}. Desde el {formatDate(item.createdAt)}.
                    {item.premiumUntil && ` Premium hasta el ${formatDate(item.premiumUntil)}.`}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
                    <Link
                      href={`/admin/suscripciones?estado=todas&q=${encodeURIComponent(item.email)}`}
                      className="py-1 text-numero underline underline-offset-4"
                    >
                      Ver sus suscripciones
                    </Link>
                    {item.whatsapp && (
                      <a href={whatsappLink(item.whatsapp, `Hola ${item.name}, te escribo de WANNT by Agobe.`)} target="_blank" rel="noreferrer" className="py-1 text-numero underline underline-offset-4">
                        WhatsApp +{item.whatsapp}
                      </a>
                    )}
                  </p>
                </div>
                {item.role !== "admin" && (
                  <div>
                    <ConfirmAction action={resetPasswordAction} trigger="Nueva contraseña" title="Crear contraseña temporal" confirm="Crear contraseña">
                      <input type="hidden" name="id" value={item.id} />
                      <p>La contraseña actual de {item.name} deja de servir y se cierran sus sesiones.</p>
                    </ConfirmAction>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Wrap>
  );
}
