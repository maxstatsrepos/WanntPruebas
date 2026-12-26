export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Railway solo recibe tráfico si el esquema y la cuenta inicial están listos.
  // Los errores abortan el arranque en vez de dejar un login roto.
  const { ensureStreamSchema, migrateDatabase } = await import("@/db");
  if (process.env.AUTO_MIGRATE !== "false") {
    await migrateDatabase();
  } else {
    await ensureStreamSchema().catch((error) => {
      console.error("No se pudo verificar el esquema de canales:", error);
    });
  }
  const [{ seedOnce }, { bootstrapAdmin }, { startBackgroundRefresh }] = await Promise.all([
    import("@/lib/seed"),
    import("@/lib/bootstrap-admin"),
    import("@/lib/stream-resolver"),
  ]);
  await seedOnce();
  await bootstrapAdmin();
  // Renueva las señales aunque nadie tenga la página abierta.
  startBackgroundRefresh();
}
