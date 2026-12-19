import {
  customType,
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { boards } from "./boards";

/** Raw binary column used for encoded Yjs documents and snapshots. */
export const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
  toDriver(value) {
    return Buffer.from(value);
  },
  fromDriver(value) {
    return new Uint8Array(value);
  },
});

/**
 * Latest persisted Yjs document per board (one row per board).
 * `version` is incremented on every successful write and doubles as a
 * compare-and-swap guard.
 */
export const boardDocuments = pgTable("board_documents", {
  boardId: uuid("board_id")
    .primaryKey()
    .references(() => boards.id, { onDelete: "cascade" }),
  state: bytea("state").notNull(),
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Point-in-time encoded copies of a board document. Snapshots are not used
 * for live sync; they provide recovery points and are pruned by retention.
 */
export const boardSnapshots = pgTable(
  "board_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    state: bytea("state").notNull(),
    version: integer("version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("board_snapshots_board_created_idx").on(table.boardId, table.createdAt),
  ],
);

/**
 * Fallback transport for large Yjs updates relayed between collaboration
 * server instances via Postgres notifications (NOTIFY payloads are capped at
 * 8 kB). Small updates travel inline in the notification instead.
 */
export const collabSyncEvents = pgTable(
  "collab_sync_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 16 }).notNull(),
    payload: bytea("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("collab_sync_events_created_idx").on(table.createdAt)],
);
