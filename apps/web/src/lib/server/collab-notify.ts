import { sql } from "drizzle-orm";
import type { Database } from "@forma/db";

const CHANNEL = "forma_collab_invalidation";

/**
 * Publishes board-invalidation notifications so collaboration servers can
 * re-check access immediately instead of waiting for the periodic sweep.
 * Failures are logged and swallowed: the periodic revalidation remains the
 * safety net.
 */
export async function notifyBoardAccessChanged(
  db: Database,
  boardIds: string | readonly string[],
): Promise<void> {
  const ids = typeof boardIds === "string" ? [boardIds] : boardIds;
  if (ids.length === 0) return;
  try {
    for (const id of ids) {
      await db.execute(sql`select pg_notify(${CHANNEL}, ${id})`);
    }
  } catch (error) {
    console.error("[collab-notify] failed to publish invalidation:", error);
  }
}
