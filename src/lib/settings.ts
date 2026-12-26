import { inArray } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { db } from "@/db";
import { settings } from "@/db/schema";
import type { PaymentMethodConfig } from "@/types";

export const paymentMethodsSchema = z.array(
  z.object({
    method: z.enum(["transferencia", "zelle", "saldo_movil", "otro"]),
    label: z.string(),
    currency: z.enum(["CUP", "USD"]),
    details: z.string(),
    enabled: z.boolean(),
  }),
);

export const DEFAULT_METHODS: PaymentMethodConfig[] = [
  { method: "transferencia", label: "Transferencia bancaria", currency: "CUP", details: "", enabled: false },
  { method: "zelle", label: "Zelle", currency: "USD", details: "", enabled: false },
  { method: "saldo_movil", label: "Saldo móvil", currency: "CUP", details: "", enabled: false },
  { method: "otro", label: "Otra vía", currency: "CUP", details: "", enabled: false },
];

export const getSettings = cache(async () => {
  const rows = await db.select().from(settings).where(inArray(settings.key, ["whatsapp", "payment_methods"]));
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const whatsapp = z.object({ number: z.string() }).safeParse(byKey.get("whatsapp"));
  const methods = paymentMethodsSchema.safeParse(byKey.get("payment_methods"));
  return {
    whatsappNumber: whatsapp.success ? whatsapp.data.number : "",
    paymentMethods: methods.success ? methods.data : DEFAULT_METHODS,
  };
});

/** El valor siempre es objeto o arreglo: Drizzle reinterpreta los textos sueltos en jsonb. */
export async function saveSetting(key: "whatsapp" | "payment_methods", value: object) {
  const updatedAt = new Date();
  await db
    .insert(settings)
    .values({ key, value, updatedAt })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt } });
}
