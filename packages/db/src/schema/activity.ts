import { index, jsonb, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./auth";
import { boards } from "./boards";
import { workspaces } from "./workspaces";

/**
 * Audit trail of security-relevant workspace activity. Board-scoped actions
 * are recorded under the board's workspace; deleting a board keeps the entry
 * with `board_id` set to null, and deleting an actor keeps the snapshot name.
 */
export const workspaceActivity = pgTable(
  "workspace_activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    boardId: uuid("board_id").references(() => boards.id, { onDelete: "set null" }),
    actorId: varchar("actor_id", { length: 256 }).references(() => users.id, {
      onDelete: "set null",
    }),
    actorName: varchar("actor_name", { length: 120 }).notNull().default("System"),
    action: varchar("action", { length: 64 }).notNull(),
    targetType: varchar("target_type", { length: 32 }).notNull(),
    targetId: varchar("target_id", { length: 256 }),
    targetLabel: varchar("target_label", { length: 320 }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("workspace_activity_workspace_created_idx").on(table.workspaceId, table.createdAt),
    index("workspace_activity_board_idx").on(table.boardId),
  ],
);
