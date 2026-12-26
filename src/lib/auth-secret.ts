import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

const KEY = "auth_secret";
let cached: string | undefined;

/** AUTH_SECRET manda. Si no está, se genera uno la primera vez y se guarda en la base. */
export async function getAuthSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (cached) return cached;
  await db
    .insert(settings)
    .values({ key: KEY, value: { secret: randomBytes(32).toString("base64") } })
    .onConflictDoNothing();
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  cached = (row.value as { secret: string }).secret;
  return cached;
}
