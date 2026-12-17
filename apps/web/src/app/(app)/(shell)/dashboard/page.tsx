import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardView } from "@/features/dashboard/components/dashboard-view";
import { PendingInvitations } from "@/features/invitations/components/pending-invitations";
import { listBoards } from "@/features/boards/server/service";
import {
  dashboardListOptions,
  readDashboardFilters,
} from "@/features/boards/server/filters";
import { listWorkspaces } from "@/features/workspaces/server/service";
import { getServerSessionUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getServerSessionUser();
  if (!user) redirect("/sign-in");
  const db = getDb();
  const filters = readDashboardFilters(await searchParams);
  const [workspaces, boards] = await Promise.all([
    listWorkspaces(db, user.id),
    listBoards(db, user.id, dashboardListOptions(filters)),
  ]);
  return (
    <>
      <PendingInvitations />
      <DashboardView
        key="all"
        user={user}
        workspaces={workspaces}
        initialBoards={boards}
        activeWorkspace={null}
        initialFilters={filters}
      />
    </>
  );
}
