import { randomBytes, randomUUID } from "node:crypto";
import { createEmptyDocumentState } from "@forma/collaboration";
import type { BoardTemplateId } from "@forma/shared";
import { createTemplateDocumentState } from "@/features/boards/server/templates";
import {
  boardDocuments,
  boardInviteLinks,
  boardMembers,
  boards,
  users,
  workspaceMembers,
  workspaces,
  type Database,
} from "@forma/db";

export interface StartGuestBoardInput {
  name: string;
  title?: string | undefined;
  template?: BoardTemplateId | undefined;
}

export interface StartedGuestBoard {
  boardId: string;
  linkId: string;
  name: string;
}

/**
 * Creates an anonymous board owned by a non-login service user. The creator
 * gets an owner-scoped guest session (owner guest link) so they can edit,
 * rename and share the board without creating an account.
 */
export async function startGuestBoard(
  db: Database,
  input: StartGuestBoardInput,
): Promise<StartedGuestBoard> {
  const syntheticUserUuid = randomUUID();
  const syntheticUserId = `guest-${syntheticUserUuid}`;
  const syntheticEmail = `guest-${syntheticUserUuid}@guests.forma.local`;
  const workspaceName = `${input.name}'s workspace`.slice(0, 60);
  const boardTitle = (input.title?.trim() || "Untitled board").slice(0, 80);
  const linkToken = randomBytes(24).toString("base64url");

  return db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: syntheticUserId,
      name: input.name,
      email: syntheticEmail,
      emailVerified: false,
    });
    const insertedWorkspace = await tx
      .insert(workspaces)
      .values({ name: workspaceName, ownerId: syntheticUserId })
      .returning({ id: workspaces.id });
    const workspaceId = insertedWorkspace[0]?.id;
    if (!workspaceId) throw new Error("Workspace insert returned no row");
    await tx
      .insert(workspaceMembers)
      .values({ workspaceId, userId: syntheticUserId, role: "owner" });
    const insertedBoard = await tx
      .insert(boards)
      .values({ workspaceId, createdBy: syntheticUserId, title: boardTitle })
      .returning({ id: boards.id });
    const boardId = insertedBoard[0]?.id;
    if (!boardId) throw new Error("Board insert returned no row");
    await tx
      .insert(boardMembers)
      .values({ boardId, userId: syntheticUserId, role: "owner" });
    await tx
      .insert(boardDocuments)
      .values({
        boardId,
        state: Buffer.from(
          input.template && input.template !== "blank"
            ? createTemplateDocumentState(input.template)
            : createEmptyDocumentState(),
        ),
        version: 0,
      })
      .onConflictDoNothing();
    const insertedLink = await tx
      .insert(boardInviteLinks)
      .values({
        boardId,
        token: linkToken,
        role: "owner",
        kind: "guest",
        createdBy: syntheticUserId,
        expiresAt: null,
      })
      .returning({ id: boardInviteLinks.id });
    const linkId = insertedLink[0]?.id;
    if (!linkId) throw new Error("Guest link insert returned no row");
    return { boardId, linkId, name: input.name };
  });
}
