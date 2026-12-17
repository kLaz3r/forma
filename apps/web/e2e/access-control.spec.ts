import { expect, test } from "@playwright/test";
import { closeDb, getPersistedElements, sleep, waitForPersistedElements } from "./db";
import {
  clickCanvas,
  closeShareDialog,
  createBoard,
  createWorkspace,
  expectSelectable,
  inviteFromShareDialog,
  signUp,
  waitForCanvas,
} from "./helpers";

test.afterAll(async () => {
  await closeDb();
});

test("access control: denied until invited, read-only as viewer, editable after promotion, denied after removal", async ({
  browser,
}) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  try {
    const accountB = await signUp(pageB, "Bob Builder", "access-b");
    await signUp(pageA, "Alice Architect", "access-a");
    await createWorkspace(pageA, "Access Studio");
    const boardId = await createBoard(pageA, "Private Board");
    const boardUrl = pageA.url();

    // A adds one rectangle so there is something to see later.
    await pageA.getByTestId("tool-rectangle").click();
    await clickCanvas(pageA, 320, 220);
    await waitForPersistedElements(boardId, (elements) => elements.length === 1);

    // B is not a member: the board page denies access and never mounts the canvas.
    await pageB.goto(boardUrl);
    await expect(
      pageB.getByRole("heading", { name: "You don't have access to this board" }),
    ).toBeVisible();
    await expect(pageB.getByTestId("canvas-container")).toHaveCount(0);

    // A invites B as a viewer.
    await inviteFromShareDialog(pageA, accountB.email, "viewer", "Bob Builder");

    // B reloads: read-only experience.
    await pageB.reload();
    await waitForCanvas(pageB);
    await expect(pageB.getByTestId("view-only-status")).toHaveText(/View only/);
    await expect(pageB.getByTestId("tool-rectangle")).toHaveCount(0);
    await expect(pageB.getByTestId("tool-sticky")).toHaveCount(0);

    // A viewer can select but gets no edit toolbar, and shortcuts cannot edit.
    await clickCanvas(pageB, 410, 275);
    await expect(pageB.getByTestId("context-toolbar")).toHaveCount(0);
    await pageB.keyboard.press("Delete");
    await pageB.keyboard.press("r");
    await sleep(400);
    expect(await getPersistedElements(boardId)).toHaveLength(1);
    expect(pageB.url()).toBe(boardUrl);

    // A promotes B to editor.
    await pageA.getByTestId("share-button").click();
    const roleSelect = pageA.getByLabel("Role for Bob Builder");
    await expect(roleSelect).toBeVisible();
    await roleSelect.selectOption("editor");
    await expect(roleSelect).toHaveValue("editor");
    await closeShareDialog(pageA);

    // B reloads and can edit now.
    await pageB.reload();
    await waitForCanvas(pageB);
    await expect(pageB.getByTestId("tool-rectangle")).toBeVisible();
    await pageB.getByTestId("tool-rectangle").click();
    await clickCanvas(pageB, 600, 240);
    await waitForPersistedElements(boardId, (elements) => elements.length === 2);

    // Clear A's own selection so the toolbar can only reappear if the click
    // actually hits the shape B just created (rectangle at 600,240 -> centre 690,295).
    await pageA.getByTestId("tool-select").click();
    await pageA.keyboard.press("Escape");
    await expect(pageA.getByTestId("context-toolbar")).toBeHidden();
    await expectSelectable(pageA, 690, 295);

    // A removes B from the board.
    await pageA.getByTestId("share-button").click();
    const dialog = pageA.getByTestId("share-dialog");
    await expect(dialog.getByTestId("members-list")).toContainText("Bob Builder");
    await dialog.getByRole("button", { name: "Remove Bob Builder" }).click();
    await expect(dialog.getByTestId("members-list")).not.toContainText("Bob Builder");
    await closeShareDialog(pageA);

    // B's access is gone on the next load.
    await pageB.reload();
    await expect(
      pageB.getByRole("heading", { name: "You don't have access to this board" }),
    ).toBeVisible();
    await expect(pageB.getByTestId("canvas-container")).toHaveCount(0);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
