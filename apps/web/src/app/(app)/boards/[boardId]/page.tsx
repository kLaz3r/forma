import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccessDenied } from "@/features/access/components/access-denied";
import { BoardWorkspace } from "@/features/canvas/components/BoardWorkspace";
import { getBoardDetail } from "@/features/boards/server/service";
import { ApiError, isUuid } from "@/lib/server/api";
import { getServerSessionUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ boardId: string }>;
}): Promise<Metadata> {
  const user = await getServerSessionUser();
  const { boardId } = await params;
  if (!user || !isUuid(boardId)) return { title: "Board" };
  try {
    const detail = await getBoardDetail(getDb(), user.id, boardId, "viewer");
    return { title: detail.board.title };
  } catch {
    return { title: "Board" };
  }
}

export default async function BoardPage({
  params,
}: {
  params: Promise<{ boardId: string }>;
}) {
  const user = await getServerSessionUser();
  if (!user) redirect("/sign-in");
  const { boardId } = await params;
  if (!isUuid(boardId)) notFound();

  let detail;
  try {
    detail = await getBoardDetail(getDb(), user.id, boardId, "viewer");
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 404) notFound();
      if (error.status === 403) {
        return (
          <AccessDenied
            title="You don't have access to this board"
            message="Boards are private to the people their owners invite. Ask a board owner to share it with you, or head back to your dashboard."
          />
        );
      }
    }
    throw error;
  }

  const collabUrl = process.env.NEXT_PUBLIC_COLLAB_URL ?? "ws://localhost:1234";

  return (
    <BoardWorkspace
      key={detail.board.id}
      board={detail.board}
      user={user}
      collabUrl={collabUrl}
    />
  );
}
