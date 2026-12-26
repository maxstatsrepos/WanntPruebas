import { cookies } from "next/headers";

export const DATA_SAVER_COOKIE = "ahorro";

/** Modo ahorro: el servidor ni siquiera manda las imágenes. */
export async function isDataSaver() {
  return (await cookies()).get(DATA_SAVER_COOKIE)?.value === "1";
}
