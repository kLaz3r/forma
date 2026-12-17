import { notFound, redirect } from "next/navigation";
import { AccessDenied } from "@/features/access/components/access-denied";
import { DashboardView } from "@/features/dashboard/components/dashboard-view";
import { listBoards } from "@/features/boards/server/service";
import {
  getWorkspaceForUser,
  listWorkspaces,
} from "@/features/workspaces/server/service";
import { ApiError, isUuid } from "@/lib/server/api";
import { getServerSessionUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const user = await getServerSessionUser();
  if (!user) redirect("/sign-in");
  const { workspaceId } = await params;
  if (!isUuid(workspaceId)) notFound();

  const db = getDb();
  let workspace;
  try {
    workspace = await getWorkspaceForUser(db, user.id, workspaceId);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 404) notFound();
      if (error.status === 403) {
        return (
          <AccessDenied
            title="You don't have access to this workspace"
            message="This workspace is private to its members. Ask its owner to add you, or head back to your own workspaces."
          />
        );
      }
    }
    throw error;
  }

  const [workspaces, boards] = await Promise.all([
    listWorkspaces(db, user.id),
    listBoards(db, user.id, { workspaceId, page: 1, limit: 9 }),
  ]);

  return (
    <DashboardView
      key={workspace.id}
      user={user}
      workspaces={workspaces}
      initialBoards={boards}
      activeWorkspace={workspace}
    />
  );
}
