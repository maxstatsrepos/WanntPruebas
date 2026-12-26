import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const shared = globalThis as typeof globalThis & { wanntPool?: Pool };

function createPool(url: string | undefined, max = 5) {
  if (!url) throw new Error("Falta DATABASE_URL");
  const instance = new Pool({
    connectionString: url.replace(/([?&]sslmode=)require(?=&|$)/, "$1verify-full"),
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 20_000,
    keepAlive: true,
  });
  // Neon puede cerrar conexiones inactivas al suspender el cómputo.
  instance.on("error", (error) => console.error("Conexión inactiva cerrada:", error.message));
  return instance;
}

export const pool = shared.wanntPool ??= createPool(process.env.DATABASE_URL);
export const db = drizzle(pool);

/** La cadena directa de Neon se usa exclusivamente para DDL, si está configurada. */
export async function migrateDatabase() {
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const direct = process.env.DATABASE_URL_UNPOOLED;
  const migrations = direct ? createPool(direct, 1) : null;
  try {
    await migrate(migrations ? drizzle(migrations) : db, { migrationsFolder: "./drizzle" });
  } finally {
    await migrations?.end();
  }
}
