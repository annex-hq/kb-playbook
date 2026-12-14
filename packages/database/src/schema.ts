import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Fixed-window counters of the rate limiter, one row per key. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
});
