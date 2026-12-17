import { expect, test } from "@playwright/test";
import { closeDb, waitForPersistedElements } from "./db";
import {
  clickCanvas,
  createBoard,
  createWorkspace,
  dragOnCanvas,
  expectSelectable,
  inviteFromShareDialog,
  signUp,
  waitForCanvas,
} from "./helpers";

test.afterAll(async () => {
  await closeDb();
});

test("reconnection: a client that leaves and returns converges with changes made while it was away", async ({
  browser,
}) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  let pageB = await contextB.newPage();

  try {
    const accountB = await signUp(pageB, "Bob Builder", "reconnect-b");
    await signUp(pageA, "Alice Architect", "reconnect-a");
    await createWorkspace(pageA, "Reconnect Studio");
    const boardId = await createBoard(pageA, "Resilient Board");
    const boardUrl = pageA.url();
    await inviteFromShareDialog(pageA, accountB.email, "editor", "Bob Builder");

    await pageB.goto(boardUrl);
    await waitForCanvas(pageB);
    await waitForCanvas(pageA);

    // B's session goes away completely (tab closed, connection dropped).
    await pageB.close();

    // A keeps working while B is offline.
    await pageA.getByTestId("tool-sticky").click();
    await clickCanvas(pageA, 300, 220);
    const editor = pageA.getByTestId("canvas-text-editor");
    await expect(editor).toBeVisible();
    await editor.fill("While you were away");
    await editor.press("Escape");
    await expect(editor).toBeHidden();
    await expect(pageA.getByTestId("tool-sticky")).toHaveAttribute("aria-pressed", "true");
    await waitForPersistedElements(boardId, (elements) =>
      elements.some((element) => element.type === "sticky" && element.text === "While you were away"),
    );
    await pageA.getByTestId("tool-select").click();

    // B reconnects in a fresh tab (same signed-in session) and catches up from persistence.
    pageB = await contextB.newPage();
    await pageB.goto(boardUrl);
    await waitForCanvas(pageB);

    // B can select the sticky note that was created while B was away (300,220 -> 180x180 box).
    await expectSelectable(pageB, 360, 280);

    // B moves it after reconnecting; A receives the change live.
    await dragOnCanvas(pageB, { x: 360, y: 280 }, { x: 520, y: 300 });
    await waitForPersistedElements(boardId, (elements) => {
      const sticky = elements.find((element) => element.type === "sticky");
      return sticky !== undefined && Math.abs(sticky.x - 460) < 2;
    });
    await clickCanvas(pageA, 360, 280);
    await expect(pageA.getByTestId("context-toolbar")).toBeHidden();
    await expectSelectable(pageA, 520, 300);

    // B creates another shape; A receives it without a refresh.
    await pageB.getByTestId("tool-ellipse").click();
    await clickCanvas(pageB, 660, 240);
    await waitForPersistedElements(boardId, (elements) => elements.length === 2);
    // Clear A's selection first, then prove the ellipse created by B is selectable on A.
    await clickCanvas(pageA, 100, 520);
    await expect(pageA.getByTestId("context-toolbar")).toBeHidden();
    await expectSelectable(pageA, 740, 295);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
