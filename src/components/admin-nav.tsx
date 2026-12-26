"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/admin", "Resumen"],
  ["/admin/suscripciones", "Suscripciones"],
  ["/admin/pagos", "Pagos"],
  ["/admin/eventos", "Eventos"],
  ["/admin/canales", "Canales"],
  ["/admin/fuentes", "Fuentes"],
  ["/admin/planes", "Planes"],
  ["/admin/usuarios", "Usuarios"],
  ["/admin/configuracion", "Configuración"],
] as const;

export function AdminNav({ pending }: { pending: number }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Administración" className="border-b border-raya bg-tablero">
      <div className="mx-auto flex max-w-7xl flex-wrap gap-x-0 overflow-x-auto px-2 sm:px-4 xl:px-6">
        {LINKS.map(([href, label]) => {
          const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 px-2 text-[.83rem] xl:px-3.5 xl:text-sm font-semibold ${
                active ? "border-acento text-numero" : "border-transparent text-polvo hover:text-numero"
              }`}
            >
              {label}
              {href === "/admin/suscripciones" && pending > 0 && (
                <span className="rounded bg-numero px-1.5 py-0.5 text-xs font-bold text-noche">
                  {pending}<span className="sr-only"> pendientes</span>
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
