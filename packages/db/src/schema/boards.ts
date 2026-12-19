import {
  index,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { BOARD_ROLES, INVITE_LINK_KINDS } from "@forma/shared";
import { users } from "./auth";
import { workspaces } from "./workspaces";

export const boardRoleEnum = pgEnum("board_role", BOARD_ROLES);
export const inviteLinkKindEnum = pgEnum("board_invite_link_kind", INVITE_LINK_KINDS);

export const boards = pgTable(
  "boards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    createdBy: varchar("created_by", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 80 }).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("boards_workspace_updated_idx").on(table.workspaceId, table.updatedAt),
    index("boards_updated_idx").on(table.updatedAt),
    index("boards_created_by_idx").on(table.createdBy),
  ],
);

export const boardMembers = pgTable(
  "board_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: boardRoleEnum("role").notNull().default("editor"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("board_members_board_user_unique").on(table.boardId, table.userId),
    index("board_members_user_id_idx").on(table.userId),
  ],
);

/** Shareable invite links that grant editor or viewer access to a board. */
export const boardInviteLinks = pgTable(
  "board_invite_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    token: varchar("token", { length: 64 }).notNull().unique(),
    role: boardRoleEnum("role").notNull().default("editor"),
    kind: inviteLinkKindEnum("kind").notNull().default("member"),
    createdBy: varchar("created_by", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("board_invite_links_board_id_idx").on(table.boardId)],
);

/** Per-user starred boards shown first/filterable on the dashboard. */
export const boardFavorites = pgTable(
  "board_favorites",
  {
    boardId: uuid("board_id")
      .notNull()
      .references(() => boards.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.boardId, table.userId] }),
    index("board_favorites_user_id_idx").on(table.userId),
  ],
);
