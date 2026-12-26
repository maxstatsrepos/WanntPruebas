export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { ensureStreamSchema, migrateDatabase } = await import("@/db");
  if (process.env.AUTO_MIGRATE !== "false") {
    await migrateDatabase();
  } else {
    await ensureStreamSchema().catch((error) => {
      console.error("No se pudo verificar el esquema de canales:", error);
    });
  }
  const [{ seedOnce }, { bootstrapAdmin }] = await Promise.all([
    import("@/lib/seed"),
    import("@/lib/bootstrap-admin"),
  ]);
  await seedOnce();
  await bootstrapAdmin();
}
