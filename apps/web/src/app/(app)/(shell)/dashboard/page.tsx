import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardView } from "@/features/dashboard/components/dashboard-view";
import { listBoards } from "@/features/boards/server/service";
import { listWorkspaces } from "@/features/workspaces/server/service";
import { getServerSessionUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getServerSessionUser();
  if (!user) redirect("/sign-in");
  const db = getDb();
  const [workspaces, boards] = await Promise.all([
    listWorkspaces(db, user.id),
    listBoards(db, user.id, { page: 1, limit: 9 }),
  ]);
  return (
    <DashboardView
      key="all"
      user={user}
      workspaces={workspaces}
      initialBoards={boards}
      activeWorkspace={null}
    />
  );
}
