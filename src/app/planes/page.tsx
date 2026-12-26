import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

/** Enlaces guardados de la versión anterior. */
export default async function PlansPage() {
  const user = await getCurrentUser();
  redirect(user ? "/suscripcion#planes" : "/#planes");
}
