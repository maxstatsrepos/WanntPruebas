export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Railway solo recibe tráfico si el esquema y la cuenta inicial están listos.
  // Los errores abortan el arranque en vez de dejar un login roto.
  if (process.env.AUTO_MIGRATE !== "false") {
    const { migrateDatabase } = await import("@/db");
    await migrateDatabase();
  }
  const [{ seedOnce }, { bootstrapAdmin }] = await Promise.all([
    import("@/lib/seed"),
    import("@/lib/bootstrap-admin"),
  ]);
  await seedOnce();
  await bootstrapAdmin();
}
