import { eq } from "drizzle-orm";
import { db } from "@/db";
import { uploads } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isUuid } from "@/lib/events";

const notFound = () => new Response("No encontrado", { status: 404 });

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const [meta] = await db
    .select({ kind: uploads.kind, ownerId: uploads.ownerId })
    .from(uploads)
    .where(eq(uploads.id, id));
  if (!meta) return notFound();

  // Un comprobante solo lo ven su dueño y el administrador.
  if (meta.kind === "proof") {
    const user = await getCurrentUser();
    if (!user || (!user.isAdmin && user.id !== meta.ownerId)) return notFound();
  }
  const [file] = await db
    .select({ data: uploads.data, mime: uploads.mime })
    .from(uploads)
    .where(eq(uploads.id, id));
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime,
      "Cache-Control":
        meta.kind === "proof" ? "private, no-store" : "public, max-age=31536000, immutable",
    },
  });
}
