import { expect, test } from "@playwright/test";
import { closeDb, waitForPersistedComments, waitForPersistedElements } from "./db";
import {
  clickCanvas,
  createBoard,
  createWorkspace,
  signUp,
  waitForCanvas,
} from "./helpers";

test.afterAll(async () => {
  await closeDb();
});

test("comments: create a thread, reply, resolve and reopen", async ({ page }) => {
  await signUp(page, "Commenter One", "comments");
  await createWorkspace(page, "Comment Studio");
  const boardId = await createBoard(page, "Discussion Board");

  await page.getByTestId("tool-comment").click();
  await clickCanvas(page, 320, 240);
  const composer = page.getByTestId("comment-composer");
  await expect(composer).toBeVisible();
  await page.getByTestId("comment-input").fill("Can we simplify this flow?");
  await page.getByTestId("comment-submit").click();
  await expect(composer).toBeHidden();

  const pin = page.getByTestId("comment-pin").first();
  await expect(pin).toBeVisible();
  // Submitting a comment opens its thread immediately.
  const thread = page.getByTestId("comment-thread");
  await expect(thread).toContainText("Can we simplify this flow?");

  await page.getByTestId("comment-reply-input").fill("Yes, I'll take a look.");
  await page.getByTestId("comment-reply-submit").click();
  await expect(page.getByTestId("comment-reply")).toContainText("Yes, I'll take a look.");

  await page.getByTestId("comment-resolve").click();
  await expect(page.getByTestId("comment-resolve")).toHaveAttribute("aria-label", "Reopen comment");
  await page.getByTestId("comment-resolve").click();
  await expect(page.getByTestId("comment-resolve")).toHaveAttribute("aria-label", "Resolve comment");

  // Toggle the thread closed, then verify the thread and reply persisted to Postgres.
  await pin.click();
  await expect(thread).toBeHidden();
  const persisted = await waitForPersistedComments(
    boardId,
    (comments) =>
      comments.length === 1 &&
      comments[0]?.body === "Can we simplify this flow?" &&
      comments[0]?.replies.length === 1,
  );
  expect(persisted[0]?.replies[0]?.body).toBe("Yes, I'll take a look.");
  await waitForPersistedElements(boardId, (elements) => elements.length === 0);
});

test("components: save a selection to the library and insert it on the board", async ({ page }) => {
  await signUp(page, "Component Creator", "components");
  await createWorkspace(page, "Component Studio");
  const boardId = await createBoard(page, "Library Board");

  await page.getByTestId("tool-rectangle").click();
  await clickCanvas(page, 320, 220);
  await page.getByTestId("tool-select").click();
  await clickCanvas(page, 410, 275);
  await expect(page.getByTestId("context-toolbar")).toBeVisible();
  await page.getByTestId("save-component").click();
  const dialog = page.getByTestId("save-component-dialog");
  await expect(dialog).toBeVisible();
  await page.getByTestId("component-name-input").fill("Card block");
  await page.getByTestId("component-description-input").fill("Reusable rectangle");
  await page.getByTestId("save-component-submit").click();
  await expect(dialog).toBeHidden();

  await page.getByTestId("components-button").click();
  const panel = page.getByTestId("components-panel");
  await expect(panel).toBeVisible();
  const item = page.getByTestId("component-item").filter({ hasText: "Card block" });
  await expect(item).toBeVisible();
  await item.getByTestId("component-insert").click();
  await waitForPersistedElements(boardId, (elements) => elements.length === 2);
  await waitForCanvas(page);
});
