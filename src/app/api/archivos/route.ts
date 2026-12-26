import { and, count, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { payments, subscriptions, uploads } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/events";
import { lockOpenPayment } from "@/lib/subscriptions";

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PER_HOUR = 20;

/** Mira los primeros bytes: no se confía en el tipo que dice el navegador. */
function sniffImage(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return fail("Entra a tu cuenta para subir la imagen.", 401);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 10_000) {
    return fail("La imagen pesa más de 2 MB. Prueba con una captura de pantalla.", 413);
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = form?.get("kind");
  if (!(file instanceof File) || (kind !== "proof" && kind !== "thumbnail")) {
    return fail("Falta la imagen.", 400);
  }
  if (file.size > MAX_BYTES) {
    return fail("La imagen pesa más de 2 MB. Prueba con una captura de pantalla.", 413);
  }
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniffImage(data);
  if (!mime) return fail("Ese archivo no es una imagen JPG, PNG o WebP.", 415);

  if (kind === "thumbnail") {
    if (!user.isAdmin) return fail("Solo el administrador puede subir portadas.", 403);
    const [upload] = await db
      .insert(uploads)
      .values({ ownerId: user.id, kind, mime, data })
      .returning({ id: uploads.id });
    return Response.json({ url: `/api/archivos/${upload.id}` });
  }

  const subscriptionId = form?.get("subscriptionId");
  if (!isUuid(subscriptionId)) return fail("Falta el código de la solicitud.", 400);
  const [recent] = await db
    .select({ total: count() })
    .from(uploads)
    .where(and(eq(uploads.ownerId, user.id), gt(uploads.createdAt, new Date(Date.now() - 3_600_000))));
  if (recent.total >= MAX_PER_HOUR) {
    return fail("Subiste muchas imágenes seguidas. Espera un rato e inténtalo otra vez.", 429);
  }

  const url = await db.transaction(async (tx) => {
    const open = await lockOpenPayment(tx, subscriptionId, user.id);
    if (!open) return null;
    const [upload] = await tx
      .insert(uploads)
      .values({ ownerId: user.id, kind, mime, data })
      .returning({ id: uploads.id });
    const proofUrl = `/api/archivos/${upload.id}`;
    await tx
      .update(subscriptions)
      .set({ paymentProofUrl: proofUrl })
      .where(eq(subscriptions.id, subscriptionId));
    await tx
      .update(payments)
      .set({ proofUrl, status: "pending", verifiedAt: null, submittedAt: new Date() })
      .where(eq(payments.id, open.payment.id));
    return proofUrl;
  });
  return url ? Response.json({ url }) : fail("Esta solicitud ya no está pendiente.", 409);
}
