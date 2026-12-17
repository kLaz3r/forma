import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { boards } from "./boards";
import { workspaces } from "./workspaces";

export const invitationScopeEnum = pgEnum("invitation_scope", ["board", "workspace"]);
export const invitationStatusEnum = pgEnum("invitation_status", [
  "pending",
  "accepted",
  "rejected",
  "revoked",
  "expired",
]);

/** Pending and historical email invitations for boards and workspaces. */
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scope: invitationScopeEnum("scope").notNull(),
    boardId: uuid("board_id").references(() => boards.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 320 }).notNull(),
    role: varchar("role", { length: 32 }).notNull(),
    invitedBy: varchar("invited_by", { length: 256 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 hash of the email token; raw tokens are only sent by email. */
    tokenHash: varchar("token_hash", { length: 128 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    status: invitationStatusEnum("status").notNull().default("pending"),
    respondedBy: varchar("responded_by", { length: 256 }).references(() => users.id, {
      onDelete: "set null",
    }),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    resendCount: integer("resend_count").notNull().default(0),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("invitations_email_status_idx").on(table.email, table.status),
    index("invitations_board_id_idx").on(table.boardId),
    index("invitations_workspace_id_idx").on(table.workspaceId),
    index("invitations_invited_by_idx").on(table.invitedBy),
  ],
);

/** Outbox/audit log of invitation emails (provider-sent or dev-logged). */
export const emailNotifications = pgTable(
  "email_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invitationId: uuid("invitation_id").references(() => invitations.id, { onDelete: "set null" }),
    recipient: varchar("recipient", { length: 320 }).notNull(),
    subject: varchar("subject", { length: 300 }).notNull(),
    body: text("body").notNull(),
    template: varchar("template", { length: 64 }).notNull(),
    provider: varchar("provider", { length: 32 }).notNull().default("log"),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    index("email_notifications_invitation_id_idx").on(table.invitationId),
    index("email_notifications_recipient_idx").on(table.recipient),
  ],
);
