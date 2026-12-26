import { asc, eq } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { plans } from "@/db/schema";

export const listActivePlans = cache(() => db.select().from(plans)
  .where(eq(plans.isActive, true)).orderBy(asc(plans.durationDays), asc(plans.createdAt)));

export type Plan = typeof plans.$inferSelect;
