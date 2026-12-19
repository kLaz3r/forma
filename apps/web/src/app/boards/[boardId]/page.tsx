import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccessDenied } from "@/features/access/components/access-denied";
import { BoardWorkspace } from "@/features/canvas/components/BoardWorkspace";
import { getBoardDetail } from "@/features/boards/server/service";
import { ApiError, isUuid } from "@/lib/server/api";
import { getServerSessionUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { getGuestSessionFromHeaders } from "@/lib/server/guest";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ boardId: string }>;
}): Promise<Metadata> {
  const user = await getServerSessionUser();
  const { boardId } = await params;
  if (!isUuid(boardId)) return { title: "Board" };
  const headerList = await headers();
  const guest = user ? null : await getGuestSessionFromHeaders(headerList, boardId);
  if (!user && !guest) return { title: "Board" };
  try {
    const detail = await getBoardDetail(
      getDb(),
      user
        ? user.id
        : {
            kind: "guest",
            guestId: guest!.guestId,
            linkId: guest!.linkId,
            name: guest!.name,
          },
      boardId,
      "viewer",
    );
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
  const { boardId } = await params;
  if (!isUuid(boardId)) notFound();

  const headerList = await headers();
  const guest = user ? null : await getGuestSessionFromHeaders(headerList, boardId);
  if (!user && !guest) {
    redirect(`/sign-in?next=${encodeURIComponent(`/boards/${boardId}`)}`);
  }

  let detail;
  try {
    detail = await getBoardDetail(
      getDb(),
      user
        ? user.id
        : {
            kind: "guest",
            guestId: guest!.guestId,
            linkId: guest!.linkId,
            name: guest!.name,
          },
      boardId,
      "viewer",
    );
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 404) notFound();
      if (error.status === 403) {
        return (
          <AccessDenied
            title={guest ? "This guest link is no longer active" : "You don't have access to this board"}
            message={
              guest
                ? "Your guest access was revoked or the link expired. Ask a board owner for a new guest link."
                : "Boards are private to the people their owners invite. Ask a board owner to share it with you, or head back to your dashboard."
            }
          />
        );
      }
    }
    throw error;
  }

  const collabUrl = process.env.NEXT_PUBLIC_COLLAB_URL ?? "ws://localhost:1234";
  const boardUser = user
    ? {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }
    : {
        id: guest!.guestId,
        name: guest!.name,
        email: "",
        avatarUrl: null,
      };

  return (
    <BoardWorkspace
      key={detail.board.id}
      board={detail.board}
      user={boardUser}
      collabUrl={collabUrl}
      isGuest={!user}
    />
  );
}
