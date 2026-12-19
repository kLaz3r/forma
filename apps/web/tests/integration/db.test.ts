import { beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  boardDocuments,
  boardMembers,
  boardSnapshots,
  boards,
  users,
  workspaceMembers,
  workspaces,
} from "@forma/db";
import { runMigrations } from "@forma/db/migrate";
import { getDb } from "@/lib/server/db";

const db = getDb();

beforeAll(async () => {
  // Verify migrations apply cleanly to an empty database.
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db);
});

describe("migrations on a clean database", () => {
  it("creates every table, enum and constraint from committed migrations", async () => {
    const tables = await db.execute<{ table_name: string }>(sql`
      select table_name from information_schema.tables
      where table_schema = 'public' order by table_name
    `);
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      "accounts",
      "assets",
      "board_documents",
      "board_favorites",
      "board_invite_links",
      "board_members",
      "board_snapshots",
      "boards",
      "collab_sync_events",
      "components",
      "email_notifications",
      "invitations",
      "rate_limits",
      "sessions",
      "users",
      "verifications",
      "workspace_activity",
      "workspace_members",
      "workspaces",
    ]);
    const enums = await db.execute<{ typname: string; labels: string }>(sql`
      select t.typname, string_agg(e.enumlabel, ',' order by e.enumsortorder) as labels
      from pg_type t join pg_enum e on e.enumtypid = t.oid
      where t.typname in ('board_role', 'workspace_role', 'board_invite_link_kind')
      group by t.typname order by t.typname
    `);
    expect(enums.rows).toEqual([
      { typname: "board_invite_link_kind", labels: "member,guest" },
      { typname: "board_role", labels: "owner,editor,viewer" },
      { typname: "workspace_role", labels: "owner,member" },
    ]);
  });

  it("is idempotent when re-applied", async () => {
    await expect(runMigrations(db)).resolves.toBeUndefined();
  });
});

describe("database constraints", () => {
  async function seed(): Promise<{ workspaceId: string; boardId: string }> {
    await db.execute(
      sql`truncate table users, workspaces, workspace_members, boards, board_members, board_documents, board_snapshots, rate_limits restart identity cascade`,
    );
    await db.insert(users).values([
      { id: "u1", name: "One", email: "one@example.com" },
      { id: "u2", name: "Two", email: "two@example.com" },
    ]);
    const ws = (
      await db.insert(workspaces).values({ name: "WS", ownerId: "u1" }).returning({ id: workspaces.id })
    )[0]!;
    await db.insert(workspaceMembers).values({ workspaceId: ws.id, userId: "u1", role: "owner" });
    const board = (
      await db
        .insert(boards)
        .values({ workspaceId: ws.id, createdBy: "u1", title: "Board" })
        .returning({ id: boards.id })
    )[0]!;
    await db.insert(boardMembers).values({ boardId: board.id, userId: "u1", role: "owner" });
    await db.insert(boardDocuments).values({ boardId: board.id, state: Buffer.from([0, 0]) });
    return { workspaceId: ws.id, boardId: board.id };
  }

  it("enforces unique workspace and board memberships", async () => {
    const { workspaceId, boardId } = await seed();
    await expect(
      db.insert(workspaceMembers).values({ workspaceId, userId: "u2", role: "member" }),
    ).resolves.toBeDefined();
    await expect(
      db.insert(workspaceMembers).values({ workspaceId, userId: "u2", role: "member" }),
    ).rejects.toThrow();
    await expect(
      db.insert(boardMembers).values({ boardId, userId: "u2", role: "viewer" }),
    ).resolves.toBeDefined();
    await expect(
      db.insert(boardMembers).values({ boardId, userId: "u2", role: "editor" }),
    ).rejects.toThrow();
  });

  it("rejects invalid role values at the database level", async () => {
    const { boardId } = await seed();
    await expect(
      db.execute(
        sql`insert into board_members (board_id, user_id, role) values (${boardId}, 'u2', 'admin')`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`insert into workspace_members (workspace_id, user_id, role) select id, 'u2', 'admin' from workspaces limit 1`,
      ),
    ).rejects.toThrow();
  });

  it("keeps exactly one current document per board", async () => {
    const { boardId } = await seed();
    await expect(
      db.insert(boardDocuments).values({ boardId, state: Buffer.from([0, 0]) }),
    ).rejects.toThrow();
    await expect(
      db.insert(boardDocuments).values({ boardId: crypto.randomUUID(), state: Buffer.from([0, 0]) }),
    ).rejects.toThrow();
  });

  it("cascades workspace deletion to boards, memberships, documents and snapshots", async () => {
    const { workspaceId, boardId } = await seed();
    await db.insert(boardSnapshots).values({ boardId, state: Buffer.from([0, 0]), version: 1 });
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    expect(await db.select().from(boards)).toHaveLength(0);
    expect(await db.select().from(boardMembers)).toHaveLength(0);
    expect(await db.select().from(workspaceMembers)).toHaveLength(0);
    expect(await db.select().from(boardDocuments)).toHaveLength(0);
    expect(await db.select().from(boardSnapshots)).toHaveLength(0);
  });

  it("prevents deleting a user who still created boards", async () => {
    await seed();
    await expect(db.delete(users).where(eq(users.id, "u1"))).rejects.toThrow();
    await expect(db.delete(users).where(eq(users.id, "u2"))).resolves.toBeDefined();
  });
});
