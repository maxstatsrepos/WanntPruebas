import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const shared = globalThis as typeof globalThis & {
  wanntPool?: Pool;
  wanntStreamSchemaReady?: Promise<void>;
};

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

export const pool = (shared.wanntPool ??= createPool(process.env.DATABASE_URL));
export const db = drizzle(pool);

/**
 * Garantiza de forma idempotente que la tabla channels y las columnas de
 * fuentes automáticas existan incluso si la migración 0003 no se corrió aún
 * o si la base en Neon fue creada inicialmente con drizzle-kit push.
 */
export function ensureStreamSchema(): Promise<void> {
  if (!shared.wanntStreamSchemaReady) {
    shared.wanntStreamSchemaReady = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "channels" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "name" text NOT NULL,
          "description" text DEFAULT '' NOT NULL,
          "sport_id" uuid NOT NULL REFERENCES "public"."sports"("id"),
          "stream_url" text,
          "source_url" text,
          "last_resolved_at" timestamp with time zone,
          "resolved_expires_at" timestamp with time zone,
          "resolve_error" text,
          "thumbnail" text,
          "is_premium" boolean DEFAULT false NOT NULL,
          "is_active" boolean DEFAULT true NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL
        );
      `);
      await db.execute(sql`ALTER TABLE "channels" ALTER COLUMN "stream_url" DROP NOT NULL;`);
      await db.execute(sql`ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "source_url" text;`);
      await db.execute(sql`ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "last_resolved_at" timestamp with time zone;`);
      await db.execute(sql`ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "resolved_expires_at" timestamp with time zone;`);
      await db.execute(sql`ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "resolve_error" text;`);
      await db.execute(sql`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "end_time" timestamp with time zone;`);
      await db.execute(sql`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "source_url" text;`);
      await db.execute(sql`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "last_resolved_at" timestamp with time zone;`);
      await db.execute(sql`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "resolved_expires_at" timestamp with time zone;`);
      await db.execute(sql`ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "resolve_error" text;`);
    })().catch((error) => {
      shared.wanntStreamSchemaReady = undefined;
      throw error;
    });
  }
  return shared.wanntStreamSchemaReady;
}

/** La cadena directa de Neon se usa exclusivamente para DDL, si está configurada. */
export async function migrateDatabase() {
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const direct = process.env.DATABASE_URL_UNPOOLED;
  const migrations = direct ? createPool(direct, 1) : null;
  try {
    await migrate(migrations ? drizzle(migrations) : db, { migrationsFolder: "./drizzle" });
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code;
    // Si las tablas base ya fueron creadas con drizzle-kit push, no abortar el arranque.
    if (code === "42710" || code === "42P07") {
      console.warn("Esquema base ya presente; aplicando verificación incremental de columnas.");
    } else {
      throw error;
    }
  } finally {
    await migrations?.end();
  }
  await ensureStreamSchema();
}
