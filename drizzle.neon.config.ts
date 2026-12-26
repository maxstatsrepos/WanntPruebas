import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// Para Neon: npx drizzle-kit migrate --config drizzle.neon.config.ts
// Usa la conexión directa para migrar (DATABASE_URL_UNPOOLED) si está definida.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "",
  },
});
