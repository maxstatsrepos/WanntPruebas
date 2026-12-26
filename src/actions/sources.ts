"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { resolveSource, type StreamKind } from "@/lib/stream-resolver";
import type { FormState } from "@/types";

const schema = z.object({
  kind: z.enum(["channel", "event"]),
  id: z.uuid(),
});

/** Resuelve una fuente concreta desde el panel. No borra la URL anterior si falla. */
export async function resolveNowAction(_: FormState, data: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(data));
  if (!parsed.success) return { message: "Fuente no válida." };
  const { kind, id } = parsed.data;
  const result = await resolveSource(kind as StreamKind, id);
  revalidatePath("/admin/fuentes", "layout");
  revalidatePath("/admin/canales");
  revalidatePath("/canales", "layout");
  revalidatePath("/eventos", "layout");
  if (!result.ok) {
    return { message: `No se pudo actualizar: ${result.error} Se conserva la señal anterior.` };
  }
  return {
    ok: true,
    message: result.expiresAt
      ? `Señal actualizada. El enlace es válido hasta el ${result.expiresAt.toLocaleString("es-CU", { timeZone: "America/Havana" })}.`
      : "Señal actualizada.",
  };
}
