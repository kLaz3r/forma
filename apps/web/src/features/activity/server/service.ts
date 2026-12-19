import { desc, eq, sql } from "drizzle-orm";
import { users, workspaceActivity, type Database } from "@forma/db";
import type { Page, WorkspaceActivityAction, WorkspaceActivityDto } from "@forma/shared";
import { logWarn } from "@/lib/server/logger";
import { requireWorkspaceAccess } from "@/features/workspaces/server/service";
import { toIso } from "@/lib/server/dates";

export interface RecordActivityInput {
  workspaceId: string;
  boardId?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  action: WorkspaceActivityAction;
  targetType: string;
  targetId?: string | null;
  targetLabel?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Appends an entry to the workspace audit log. Best-effort: a logging failure
 * must never roll back the user-visible mutation that triggered it.
 */
export async function recordActivity(db: Database, input: RecordActivityInput): Promise<void> {
  try {
    let actorId: string | null = input.actorId ?? null;
    let actorName = input.actorName ?? null;
    if (actorId && !actorName) {
      const rows = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, actorId))
        .limit(1);
      if (rows[0]) actorName = rows[0].name;
      else {
        actorId = null;
        actorName = "Unknown";
      }
    }
    if (actorId) {
      const exists = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, actorId))
        .limit(1);
      if (!exists[0]) actorId = null;
    }
    await db.insert(workspaceActivity).values({
      workspaceId: input.workspaceId,
      boardId: input.boardId ?? null,
      actorId,
      actorName: (actorName ?? "System").slice(0, 120),
      action: input.action,
      targetType: input.targetType.slice(0, 32),
      targetId: input.targetId ? input.targetId.slice(0, 256) : null,
      targetLabel: input.targetLabel ? input.targetLabel.slice(0, 320) : null,
      metadata: input.metadata ?? null,
    });
  } catch (error) {
    logWarn("activity_log_failed", {
      action: input.action,
      workspaceId: input.workspaceId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function toDto(row: {
  id: string;
  workspace_id: string;
  board_id: string | null;
  actor_id: string | null;
  actor_name: string;
  action: WorkspaceActivityAction;
  target_type: string;
  target_id: string | null;
  target_label: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date | string;
}): WorkspaceActivityDto {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    boardId: row.board_id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    targetLabel: row.target_label,
    metadata: row.metadata,
    createdAt: toIso(row.created_at),
  };
}

/** Paginated audit log for a workspace (owner only). */
export async function listWorkspaceActivity(
  db: Database,
  userId: string,
  workspaceId: string,
  options: { page: number; limit: number },
): Promise<Page<WorkspaceActivityDto>> {
  await requireWorkspaceAccess(db, userId, workspaceId, "owner");
  const offset = (options.page - 1) * options.limit;
  const [rows, count] = await Promise.all([
    db
      .select({
        id: workspaceActivity.id,
        workspaceId: workspaceActivity.workspaceId,
        boardId: workspaceActivity.boardId,
        actorId: workspaceActivity.actorId,
        actorName: workspaceActivity.actorName,
        action: workspaceActivity.action,
        targetType: workspaceActivity.targetType,
        targetId: workspaceActivity.targetId,
        targetLabel: workspaceActivity.targetLabel,
        metadata: workspaceActivity.metadata,
        createdAt: workspaceActivity.createdAt,
      })
      .from(workspaceActivity)
      .where(eq(workspaceActivity.workspaceId, workspaceId))
      .orderBy(desc(workspaceActivity.createdAt), desc(workspaceActivity.id))
      .limit(options.limit)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(workspaceActivity)
      .where(eq(workspaceActivity.workspaceId, workspaceId)),
  ]);
  const data: WorkspaceActivityDto[] = rows.map((row) =>
    toDto({
      id: row.id,
      workspace_id: row.workspaceId,
      board_id: row.boardId,
      actor_id: row.actorId,
      actor_name: row.actorName,
      action: row.action as WorkspaceActivityAction,
      target_type: row.targetType,
      target_id: row.targetId,
      target_label: row.targetLabel,
      metadata: row.metadata,
      created_at: row.createdAt,
    }),
  );
  const total = count[0]?.total ?? 0;
  return {
    data,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  };
}
