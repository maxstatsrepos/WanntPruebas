import { sql } from "drizzle-orm";
import { db } from "@/db";
import { channels, events, plans, settings, sports } from "@/db/schema";
import { DEFAULT_METHODS } from "@/lib/settings";
import { normalizeWhatsapp } from "@/lib/whatsapp";

const SPORTS = [
  { name: "Béisbol", slug: "beisbol" },
  { name: "Boxeo", slug: "boxeo" },
  { name: "Fútbol", slug: "futbol" },
  { name: "Voleibol", slug: "voleibol" },
  { name: "Baloncesto", slug: "baloncesto" },
  { name: "Atletismo", slug: "atletismo" },
];

const EXAMPLE_DETAILS = {
  transferencia: "Tarjeta: 0000 0000 0000 0000\nTitular: Nombre de ejemplo\nEstos datos son de muestra, no transfieras.",
  zelle: "Correo Zelle: ejemplo@example.com\nTitular: Nombre de ejemplo\nEstos datos son de muestra, no transfieras.",
  saldo_movil: "Número: 0000 0000\nEstos datos son de muestra, no transfieras saldo.",
  otro: "",
};

const MUX = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8";
const APPLE =
  "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8";
const HOUR = 3_600_000;

export function demoChannels(ids: Map<string, string>) {
  const description = "Señal de demostración. Este video de prueba no es una transmisión deportiva real.";
  return [
    { name: "WANNT Béisbol", sportId: ids.get("beisbol")!, streamUrl: MUX, description, isPremium: false },
    { name: "WANNT Fútbol", sportId: ids.get("futbol")!, streamUrl: APPLE, description, isPremium: true },
    { name: "WANNT Basket", sportId: ids.get("baloncesto")!, streamUrl: MUX, description, isPremium: false },
    { name: "WANNT Boxeo", sportId: ids.get("boxeo")!, streamUrl: APPLE, description, isPremium: true },
  ];
}

function demoEvents(sportId: (slug: string) => string) {
  const at = (hours: number) => {
    const slot = HOUR / 2;
    return new Date(Math.round((Date.now() + hours * HOUR) / slot) * slot);
  };
  const note = "Evento de demostración. Este video de prueba no corresponde a una transmisión deportiva real.";
  return [
    { title: "Occidentales vs. Orientales", slug: "beisbol", hours: -1, status: "live", isPremium: false, streamUrl: MUX },
    { title: "Cartel de boxeo: semifinales", slug: "boxeo", hours: -0.5, status: "live", isPremium: true, streamUrl: APPLE },
    { title: "Clásico de fútbol: partido de ida", slug: "futbol", hours: 3, status: "upcoming", isPremium: true, streamUrl: MUX },
    { title: "Voleibol femenino: cuartos de final", slug: "voleibol", hours: 6, status: "upcoming", isPremium: false, streamUrl: MUX },
    { title: "Baloncesto: tercer juego de la final", slug: "baloncesto", hours: 26, status: "upcoming", isPremium: true, streamUrl: MUX },
    { title: "Atletismo: final de 100 metros", slug: "atletismo", hours: 50, status: "upcoming", isPremium: false, streamUrl: MUX },
    { title: "Béisbol: apertura de la subserie", slug: "beisbol", hours: -26, status: "ended", isPremium: false, streamUrl: MUX },
    { title: "Fútbol: repetición de la jornada", slug: "futbol", hours: -50, status: "ended", isPremium: true, streamUrl: APPLE },
  ].map(({ slug, hours, status, ...event }) => ({
    ...event,
    status: status as "live" | "upcoming" | "ended",
    description: note,
    sportId: sportId(slug),
    startTime: at(hours),
  }));
}

/** Carga los datos iniciales una sola vez. Es seguro llamarla en cada arranque. */
export async function seedOnce() {
  await db.transaction(async (tx) => {
    // Evita que dos instancias siembren a la vez.
    await tx.execute(sql`select pg_advisory_xact_lock(712026)`);
    const [done] = await tx.select().from(settings).where(sql`${settings.key} = 'seeded'`);
    if (done) return;

    const demo = process.env.SEED_DEMO === "true";
    const insertedSports = await tx.insert(sports).values(SPORTS).returning();
    await tx.insert(plans).values([
      {
        name: "Mensual",
        priceCup: 1500,
        priceUsd: 5,
        durationDays: 30,
        description: "Para probar un mes o seguir una serie completa.",
      },
      {
        name: "Trimestral",
        priceCup: 3900,
        priceUsd: 13,
        durationDays: 90,
        description: "Tres meses seguidos y te sale más barato que pagar mes a mes.",
      },
    ]);
    await tx.insert(settings).values([
      { key: "seeded", value: true },
      { key: "whatsapp", value: { number: normalizeWhatsapp(process.env.ADMIN_WHATSAPP_NUMBER ?? "") } },
      {
        key: "payment_methods",
        value: DEFAULT_METHODS.map((method) =>
          demo && method.method !== "otro"
            ? { ...method, details: EXAMPLE_DETAILS[method.method], enabled: true }
            : method,
        ),
      },
    ]);
    if (demo) {
      const ids = new Map(insertedSports.map((sport) => [sport.slug, sport.id]));
      await tx.insert(events).values(demoEvents((slug) => ids.get(slug)!));
      await tx.insert(channels).values(demoChannels(ids));
    }
  });
}
