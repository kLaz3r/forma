import { index, integer, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./auth";
import { boards } from "./boards";

/** Uploaded image assets referenced by image elements via assetId. */
export const assets = pgTable(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    // Null for assets uploaded by unauthenticated guests.
    createdBy: varchar("created_by", { length: 256 }).references(() => users.id, {
      onDelete: "cascade",
    }),
    pathname: varchar("pathname", { length: 1024 }).notNull().unique(),
    mimeType: varchar("mime_type", { length: 64 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("assets_board_id_idx").on(table.boardId)],
);
