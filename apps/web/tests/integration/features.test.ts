import { beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as Y from "yjs";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { materializeElements } from "@forma/canvas-core";
import { boardDocuments } from "@forma/db";
import { getDb } from "@/lib/server/db";
import { POST as createWorkspaceRoute } from "@/app/api/workspaces/route";
import {
  GET as listBoardsRoute,
  POST as createBoardRoute,
} from "@/app/api/boards/route";
import { GET as getBoardRoute } from "@/app/api/boards/[id]/route";
import {
  DELETE as unfavoriteRoute,
  POST as favoriteRoute,
} from "@/app/api/boards/[id]/favorite/route";
import {
  DELETE as unarchiveRoute,
  POST as archiveRoute,
} from "@/app/api/boards/[id]/archive/route";
import { POST as duplicateRoute } from "@/app/api/boards/[id]/duplicate/route";
import { POST as moveRoute } from "@/app/api/boards/[id]/move/route";
import {
  GET as listInviteLinksRoute,
  POST as createInviteLinkRoute,
} from "@/app/api/boards/[id]/invite-links/route";
import { DELETE as revokeInviteLinkRoute } from "@/app/api/boards/[id]/invite-links/[linkId]/route";
import { POST as acceptInviteRoute } from "@/app/api/invites/[token]/route";
import { GET as boardPreviewRoute } from "@/app/api/boards/[id]/preview/route";
import { GET as assetConfigRoute } from "@/app/api/boards/[id]/assets/config/route";
import { POST as uploadLocalRoute } from "@/app/api/boards/[id]/assets/upload-local/route";
import { GET as getAssetRoute } from "@/app/api/assets/[id]/route";
import {
  call,
  expectErrorShape,
  resetDatabase,
  signUp,
  type TestUser,
} from "./helpers";

let alice: TestUser;
let bob: TestUser;
let dave: TestUser;

async function createWorkspace(user: TestUser, name: string): Promise<string> {
  const res = await call(createWorkspaceRoute, {
    method: "POST",
    path: "/api/workspaces",
    cookie: user.cookie,
    body: { name },
  });
  expect(res.status).toBe(201);
  return res.json.data.id as string;
}

async function createBoard(user: TestUser, workspaceId: string, title: string): Promise<string> {
  const res = await call(createBoardRoute, {
    method: "POST",
    path: "/api/boards",
    cookie: user.cookie,
    body: { workspaceId, title },
  });
  expect(res.status).toBe(201);
  return res.json.data.id as string;
}

beforeAll(async () => {
  await resetDatabase();
  alice = await signUp("Alice Owner");
  bob = await signUp("Bob Outsider");
  dave = await signUp("Dave Outsider");
});

describe("board templates, discovery, archive, sharing and previews", () => {
  it("seeds templates, filters/sorts boards, favourites, archives, duplicates and moves", async () => {
    const ws1 = await createWorkspace(alice, "Product Workspace");
    const ws2 = await createWorkspace(alice, "Target Workspace");

    const created = await call(createBoardRoute, {
      method: "POST",
      path: "/api/boards",
      cookie: alice.cookie,
      body: { workspaceId: ws1, title: "Kanban Alpha", template: "kanban" },
    });
    expect(created.status).toBe(201);
    const boardId = created.json.data.id as string;
    expect(created.json.data).toMatchObject({ isFavorite: false, archivedAt: null });

    // Template document contains valid seeded elements.
    const db = getDb();
    const docRows = await db
      .select({ state: boardDocuments.state })
      .from(boardDocuments)
      .where(eq(boardDocuments.boardId, boardId));
    const decoded = new Y.Doc();
    Y.applyUpdate(decoded, docRows[0]!.state);
    const elements = materializeElements(decoded);
    expect(elements.length).toBeGreaterThan(4);
    expect(elements.some((element) => element.type === "sticky")).toBe(true);
    decoded.destroy();

    // Favourite toggling + favourite filter.
    expect(
      (
        await call(favoriteRoute, {
          method: "POST",
          path: `/api/boards/${boardId}/favorite`,
          cookie: alice.cookie,
          params: { id: boardId },
        })
      ).status,
    ).toBe(204);
    const favoritesOnly = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${ws1}&favorite=true`,
      cookie: alice.cookie,
    });
    expect(favoritesOnly.status).toBe(200);
    expect(favoritesOnly.json.data).toHaveLength(1);
    expect(favoritesOnly.json.data[0]).toMatchObject({ id: boardId, isFavorite: true });

    // Search + sort.
    const search = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${ws1}&q=kanban&sort=name`,
      cookie: alice.cookie,
    });
    expect(search.json.data.map((board: { id: string }) => board.id)).toEqual([boardId]);
    const noMatch = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${ws1}&q=zzz`,
      cookie: alice.cookie,
    });
    expect(noMatch.json.data).toHaveLength(0);

    // Unfavourite.
    expect(
      (
        await call(unfavoriteRoute, {
          method: "DELETE",
          path: `/api/boards/${boardId}/favorite`,
          cookie: alice.cookie,
          params: { id: boardId },
        })
      ).status,
    ).toBe(204);

    // Archive hides from default listing, archived=true shows it, restore brings it back.
    expect(
      (
        await call(archiveRoute, {
          method: "POST",
          path: `/api/boards/${boardId}/archive`,
          cookie: alice.cookie,
          params: { id: boardId },
        })
      ).status,
    ).toBe(200);
    const activeList = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${ws1}`,
      cookie: alice.cookie,
    });
    expect(activeList.json.data).toHaveLength(0);
    const archivedList = await call(listBoardsRoute, {
      path: `/api/boards?workspaceId=${ws1}&archived=true`,
      cookie: alice.cookie,
    });
    expect(archivedList.json.data.map((board: { id: string }) => board.id)).toEqual([boardId]);
    expect(archivedList.json.data[0].archivedAt).not.toBeNull();
    expect(
      (
        await call(unarchiveRoute, {
          method: "DELETE",
          path: `/api/boards/${boardId}/archive`,
          cookie: alice.cookie,
          params: { id: boardId },
        })
      ).status,
    ).toBe(200);

    // Duplicate copies the document and title.
    const duplicated = await call(duplicateRoute, {
      method: "POST",
      path: `/api/boards/${boardId}/duplicate`,
      cookie: alice.cookie,
      params: { id: boardId },
    });
    expect(duplicated.status).toBe(201);
    expect(duplicated.json.data.id).not.toBe(boardId);
    expect(duplicated.json.data.title).toContain("(copy)");
    const copyDoc = await db
      .select({ state: boardDocuments.state })
      .from(boardDocuments)
      .where(eq(boardDocuments.boardId, duplicated.json.data.id as string));
    const copyDecoded = new Y.Doc();
    Y.applyUpdate(copyDecoded, copyDoc[0]!.state);
    expect(materializeElements(copyDecoded).length).toBe(elements.length);
    copyDecoded.destroy();

    // Move to another workspace.
    const moved = await call(moveRoute, {
      method: "POST",
      path: `/api/boards/${boardId}/move`,
      cookie: alice.cookie,
      params: { id: boardId },
      body: { workspaceId: ws2 },
    });
    expect(moved.status).toBe(200);
    expect(moved.json.data).toMatchObject({ workspaceId: ws2, workspaceName: "Target Workspace" });
    expectErrorShape(
      await call(moveRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/move`,
        cookie: alice.cookie,
        params: { id: boardId },
        body: { workspaceId: "not-a-uuid" },
      }),
      422,
      "VALIDATION_ERROR",
    );
  });

  it("serves an SVG preview to board members only", async () => {
    const ws = await createWorkspace(alice, "Preview Workspace");
    const boardId = await createBoard(alice, ws, "Preview board");
    const preview = await call(boardPreviewRoute, {
      path: `/api/boards/${boardId}/preview`,
      cookie: alice.cookie,
      params: { id: boardId },
    });
    expect(preview.status).toBe(200);
    expect(preview.response.headers.get("content-type")).toContain("image/svg+xml");
    expect(preview.json).toContain("<svg");
    expectErrorShape(
      await call(boardPreviewRoute, {
        path: `/api/boards/${boardId}/preview`,
        params: { id: boardId },
      }),
      401,
      "UNAUTHORIZED",
    );
    expectErrorShape(
      await call(boardPreviewRoute, {
        path: `/api/boards/${boardId}/preview`,
        cookie: dave.cookie,
        params: { id: boardId },
      }),
      403,
      "FORBIDDEN",
    );
  });

  it("uploads, validates and serves board images", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "forma-assets-"));
    const previousDir = process.env.ASSET_LOCAL_DIR;
    const previousDriver = process.env.ASSET_STORAGE_DRIVER;
    process.env.ASSET_LOCAL_DIR = tmpDir;
    process.env.ASSET_STORAGE_DRIVER = "local";
    try {
      const ws = await createWorkspace(alice, "Image Workspace");
      const boardId = await createBoard(alice, ws, "Image board");

      const config = await call(assetConfigRoute, {
        path: `/api/boards/${boardId}/assets/config`,
        cookie: alice.cookie,
        params: { id: boardId },
      });
      expect(config.status).toBe(200);
      expect(config.json.data.driver).toBe("local");

      const png = await sharp({
        create: { width: 8, height: 6, channels: 4, background: { r: 220, g: 40, b: 40, alpha: 1 } },
      })
        .png()
        .toBuffer();
      const form = new FormData();
      form.append("file", new File([png], "red.png", { type: "image/png" }));
      const uploaded = await call(uploadLocalRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/assets/upload-local`,
        cookie: alice.cookie,
        params: { id: boardId },
        body: form,
      });
      expect(uploaded.status).toBe(201);
      expect(uploaded.json.data).toMatchObject({
        boardId,
        width: 8,
        height: 6,
        mimeType: "image/png",
        sizeBytes: png.length,
      });
      const assetId = uploaded.json.data.id as string;

      const served = await call(getAssetRoute, {
        path: `/api/assets/${assetId}`,
        cookie: alice.cookie,
        params: { id: assetId },
      });
      expect(served.status).toBe(200);
      expect(served.response.headers.get("content-type")).toBe("image/png");

      expectErrorShape(
        await call(getAssetRoute, {
          path: `/api/assets/${assetId}`,
          cookie: dave.cookie,
          params: { id: assetId },
        }),
        403,
        "FORBIDDEN",
      );

      const badForm = new FormData();
      badForm.append("file", new File(["not an image"], "note.txt", { type: "text/plain" }));
      expectErrorShape(
        await call(uploadLocalRoute, {
          method: "POST",
          path: `/api/boards/${boardId}/assets/upload-local`,
          cookie: alice.cookie,
          params: { id: boardId },
          body: badForm,
        }),
        422,
        "VALIDATION_ERROR",
      );
    } finally {
      if (previousDir === undefined) delete process.env.ASSET_LOCAL_DIR;
      else process.env.ASSET_LOCAL_DIR = previousDir;
      if (previousDriver === undefined) delete process.env.ASSET_STORAGE_DRIVER;
      else process.env.ASSET_STORAGE_DRIVER = previousDriver;
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("creates, lists, accepts and revokes board invite links", async () => {
    const ws = await createWorkspace(alice, "Invite Link Workspace");
    const boardId = await createBoard(alice, ws, "Shared via link");
    const eve = await signUp("Eve Invitee");

    expectErrorShape(
      await call(createInviteLinkRoute, {
        method: "POST",
        path: `/api/boards/${boardId}/invite-links`,
        cookie: bob.cookie,
        params: { id: boardId },
        body: { role: "editor", expiresInDays: 7 },
      }),
      403,
      "FORBIDDEN",
    );

    const created = await call(createInviteLinkRoute, {
      method: "POST",
      path: `/api/boards/${boardId}/invite-links`,
      cookie: alice.cookie,
      params: { id: boardId },
      body: { role: "viewer", expiresInDays: 7 },
    });
    expect(created.status).toBe(201);
    const link = created.json.data as { id: string; token: string; role: string };
    expect(link.role).toBe("viewer");

    const listed = await call(listInviteLinksRoute, {
      path: `/api/boards/${boardId}/invite-links`,
      cookie: alice.cookie,
      params: { id: boardId },
    });
    expect(listed.status).toBe(200);
    expect(listed.json.data.map((entry: { id: string }) => entry.id)).toEqual([link.id]);

    const accepted = await call(acceptInviteRoute, {
      method: "POST",
      path: `/api/invites/${link.token}`,
      cookie: eve.cookie,
      params: { token: link.token },
    });
    expect(accepted.status).toBe(200);
    expect(accepted.json.data).toMatchObject({ id: boardId, role: "viewer" });

    const boardRes = await call(getBoardRoute, {
      path: `/api/boards/${boardId}`,
      cookie: eve.cookie,
      params: { id: boardId },
    });
    expect(boardRes.status).toBe(200);
    expect(boardRes.json.data.role).toBe("viewer");

    const revoked = await call(revokeInviteLinkRoute, {
      method: "DELETE",
      path: `/api/boards/${boardId}/invite-links/${link.id}`,
      cookie: alice.cookie,
      params: { id: boardId, linkId: link.id },
    });
    expect(revoked.status).toBe(204);

    const late = await signUp("Late Invitee");
    expectErrorShape(
      await call(acceptInviteRoute, {
        method: "POST",
        path: `/api/invites/${link.token}`,
        cookie: late.cookie,
        params: { token: link.token },
      }),
      404,
      "NOT_FOUND",
    );
  });
});
