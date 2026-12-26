import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/**
 * Misma definición y tipos para canales y eventos, junto con la migración
 * 0003_fuentes-auto.sql. Una fábrica crea builders independientes por tabla.
 * Todos son nullable: una fuente puede guardarse antes de la primera resolución.
 */
const streamSourceColumns = () => ({
  streamUrl: text("stream_url"),
  sourceUrl: text("source_url"),
  lastResolvedAt: timestamp("last_resolved_at", { withTimezone: true }),
  resolvedExpiresAt: timestamp("resolved_expires_at", { withTimezone: true }),
  resolveError: text("resolve_error"),
});

export const roleEnum = pgEnum("role", ["user", "premium", "admin"]);
export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "pending",
  "active",
  "expired",
  "rejected",
]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "verified", "rejected"]);
export const paymentMethodEnum = pgEnum("payment_method", [
  "transferencia",
  "zelle",
  "saldo_movil",
  "otro",
]);
export const currencyEnum = pgEnum("currency", ["CUP", "USD"]);
export const eventStatusEnum = pgEnum("event_status", ["upcoming", "live", "ended"]);
export const uploadKindEnum = pgEnum("upload_kind", ["proof", "thumbnail"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("user"),
  whatsappNumber: text("whatsapp_number"),
  // Se incrementa al cambiar la contraseña para cerrar las sesiones anteriores.
  sessionVersion: integer("session_version").notNull().default(1),
  createdAt: createdAt(),
});

export const sports = pgTable("sports", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
});

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  priceCup: numeric("price_cup", { precision: 12, scale: 2, mode: "number" }).notNull(),
  priceUsd: numeric("price_usd", { precision: 12, scale: 2, mode: "number" }).notNull(),
  durationDays: integer("duration_days").notNull(),
  description: text("description").notNull().default(""),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id),
    status: subscriptionStatusEnum("status").notNull().default("pending"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    paymentProofUrl: text("payment_proof_url"),
    verifiedByAdminId: uuid("verified_by_admin_id").references((): AnyPgColumn => users.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [
    // Una sola solicitud pendiente por usuario, garantizado por la base de datos.
    uniqueIndex("subscriptions_one_pending_per_user")
      .on(t.userId)
      .where(sql`${t.status} = 'pending'`),
    index("subscriptions_user_status_idx").on(t.userId, t.status, t.expiresAt),
    index("subscriptions_status_idx").on(t.status, t.createdAt),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 12, scale: 2, mode: "number" }).notNull(),
    currency: currencyEnum("currency").notNull(),
    method: paymentMethodEnum("method").notNull(),
    proofUrl: text("proof_url"),
    status: paymentStatusEnum("status").notNull().default("pending"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
  },
  (t) => [
    index("payments_subscription_idx").on(t.subscriptionId),
    index("payments_status_idx").on(t.status, t.submittedAt),
  ],
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    sportId: uuid("sport_id")
      .notNull()
      .references(() => sports.id),
    ...streamSourceColumns(),
    thumbnail: text("thumbnail"),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    // Opcional: al llegar esta hora el evento pasa solo a "ended".
    endTime: timestamp("end_time", { withTimezone: true }),
    status: eventStatusEnum("status").notNull().default("upcoming"),
    isPremium: boolean("is_premium").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("events_status_start_idx").on(t.status, t.startTime),
    index("events_sport_idx").on(t.sportId),
  ],
);

// Las señales permanentes no tienen el ciclo de vida de un partido.
export const channels = pgTable("channels", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  sportId: uuid("sport_id").notNull().references(() => sports.id),
  ...streamSourceColumns(),
  thumbnail: text("thumbnail"),
  isPremium: boolean("is_premium").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const watchHistory = pgTable(
  "watch_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    watchedAt: timestamp("watched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("watch_history_user_event").on(t.userId, t.eventId)],
);

export const favorites = pgTable(
  "favorites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("favorites_user_event").on(t.userId, t.eventId)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Imágenes comprimidas en el teléfono antes de subir. Los comprobantes son privados.
export const uploads = pgTable("uploads", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: uploadKindEnum("kind").notNull(),
  mime: text("mime").notNull(),
  data: bytea("data").notNull(),
  createdAt: createdAt(),
});

export const loginAttempts = pgTable("login_attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
});
