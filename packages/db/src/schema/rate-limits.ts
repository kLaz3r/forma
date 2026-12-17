import { index, integer, pgTable, timestamp, varchar } from "drizzle-orm/pg-core";

/**
 * Shared fixed-window rate-limit counters. Kept in Postgres so limits hold
 * across multiple web instances; rows are deleted lazily once expired.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: varchar("key", { length: 255 }).primaryKey(),
    count: integer("count").notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("rate_limits_reset_at_idx").on(table.resetAt)],
);
