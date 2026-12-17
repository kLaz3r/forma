import { expect, test } from "@playwright/test";
import { closeDb, waitForPersistedElements } from "./db";
import {
  clickCanvas,
  createBoard,
  createWorkspace,
  dragOnCanvas,
  expectSelectable,
  inviteFromShareDialog,
  moveCursorOnCanvas,
  signUp,
  waitForCanvas,
} from "./helpers";

test.afterAll(async () => {
  await closeDb();
});

test("collaboration: two sessions see presence, cursors and each other's edits live", async ({
  browser,
}) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  try {
    const accountB = await signUp(pageB, "Bob Builder", "collab-b");
    await signUp(pageA, "Alice Architect", "collab-a");
    await createWorkspace(pageA, "Collab Studio");
    const boardId = await createBoard(pageA, "Live Board");
    const boardUrl = pageA.url();

    // A invites B as an editor through the share dialog.
    await inviteFromShareDialog(pageA, accountB.email, "editor", "Bob Builder");

    // B opens the same board in a separate browser context.
    await pageB.goto(boardUrl);
    await waitForCanvas(pageB);
    await waitForCanvas(pageA);

    // Presence: both participants see each other.
    await expect(
      pageA.locator('[data-testid="presence-avatars"] [title="Bob Builder"]'),
    ).toBeVisible();
    await expect(
      pageB.locator('[data-testid="presence-avatars"] [title="Alice Architect"]'),
    ).toBeVisible();

    // Live cursors travel over awareness in both directions.
    await moveCursorOnCanvas(pageB, 430, 330);
    await expect(pageA.getByTestId("remote-cursor").filter({ hasText: "Bob Builder" })).toBeVisible();
    await moveCursorOnCanvas(pageA, 540, 420);
    await expect(
      pageB.getByTestId("remote-cursor").filter({ hasText: "Alice Architect" }),
    ).toBeVisible();

    // A creates a rectangle; B receives it without refreshing.
    await pageA.getByTestId("tool-rectangle").click();
    await clickCanvas(pageA, 320, 220);
    await waitForPersistedElements(boardId, (elements) =>
      elements.some((element) => element.type === "rectangle"),
    );
    await expect(pageA.getByTestId("tool-rectangle")).toHaveAttribute("aria-pressed", "true");
    await pageA.getByTestId("tool-select").click();
    await expectSelectable(pageB, 410, 275);

    // B moves the rectangle; A receives the move live.
    await dragOnCanvas(pageB, { x: 410, y: 275 }, { x: 560, y: 320 });
    await waitForPersistedElements(boardId, (elements) => {
      const rectangle = elements.find((element) => element.type === "rectangle");
      return (
        rectangle !== undefined &&
        Math.abs(rectangle.x - 470) < 2 &&
        Math.abs(rectangle.y - 265) < 2
      );
    });

    // A clicks where the rectangle used to be: nothing left to select.
    await clickCanvas(pageA, 410, 275);
    await expect(pageA.getByTestId("context-toolbar")).toBeHidden();
    // A clicks its new position: the moved rectangle is selected.
    await expectSelectable(pageA, 560, 320);
    await expect(pageA.getByTestId("save-status")).toContainText("Saved", { timeout: 15_000 });
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
