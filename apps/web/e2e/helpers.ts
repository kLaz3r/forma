import { expect, type Page } from "@playwright/test";

export interface Account {
  name: string;
  email: string;
  password: string;
}

export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1_000_000)}@example.com`;
}

/** Registers a fresh account through the real sign-up UI. */
export async function signUp(page: Page, name: string, prefix = "e2e"): Promise<Account> {
  const account: Account = {
    name,
    email: uniqueEmail(prefix),
    password: "forma-e2e-password",
  };
  await page.goto("/sign-up");
  await page.getByLabel("Full name").fill(account.name);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("new-board-button")).toBeVisible();
  return account;
}

/** Creates a workspace from the dashboard/workspace sidebar and opens it. */
export async function createWorkspace(page: Page, name: string): Promise<string> {
  await page.getByRole("button", { name: "New workspace" }).first().click();
  await page.getByLabel("Workspace name").fill(name);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const workspaceId = page.url().split("/workspaces/")[1] ?? "";
  expect(workspaceId.length).toBeGreaterThan(0);
  return workspaceId;
}

/** Creates a board from the current dashboard/workspace page and opens it. */
export async function createBoard(page: Page, title: string): Promise<string> {
  await page.getByTestId("new-board-button").click();
  await page.getByLabel("Board title").fill(title);
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]+$/);
  const boardId = page.url().split("/boards/")[1] ?? "";
  expect(boardId.length).toBeGreaterThan(0);
  await waitForCanvas(page);
  return boardId;
}

/** Waits until the board page has authenticated and synced with the collab server. */
export async function waitForCanvas(page: Page): Promise<void> {
  await expect(page.getByTestId("tool-select")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("connection-overlay")).toBeHidden({ timeout: 30_000 });
}

export async function canvasBox(page: Page) {
  const box = await page.getByTestId("canvas-container").boundingBox();
  if (!box) throw new Error("Canvas container is not visible");
  return box;
}

/** Clicks at coordinates relative to the canvas container (CSS pixels). */
export async function clickCanvas(page: Page, x: number, y: number): Promise<void> {
  const box = await canvasBox(page);
  await page.mouse.click(box.x + x, box.y + y);
}

/** Drags between two canvas-relative coordinates. */
export async function dragOnCanvas(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 10,
): Promise<void> {
  const box = await canvasBox(page);
  await page.mouse.move(box.x + from.x, box.y + from.y);
  await page.mouse.down();
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps });
  await page.mouse.up();
}

/** Moves the pointer across the canvas so the collaborative cursor is published. */
export async function moveCursorOnCanvas(page: Page, x: number, y: number): Promise<void> {
  const box = await canvasBox(page);
  await page.mouse.move(box.x + x - 6, box.y + y - 4);
  await page.mouse.move(box.x + x, box.y + y, { steps: 4 });
}

/** Opens the Share dialog and invites an existing account by email. */
export async function inviteFromShareDialog(
  page: Page,
  email: string,
  role: "editor" | "viewer",
  expectedName: string,
): Promise<void> {
  await page.getByTestId("share-button").click();
  const dialog = page.getByTestId("share-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("invite-email").fill(email);
  await dialog.getByTestId("invite-role").selectOption(role);
  await dialog.getByTestId("invite-submit").click();
  await expect(dialog.getByTestId("members-list")).toContainText(expectedName);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

export async function closeShareDialog(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("share-dialog")).toBeHidden();
}

/**
 * Clicks a canvas position until the selection toolbar appears. Used when the
 * element was created by another client, so receipt over the WebSocket may
 * take a moment.
 */
export async function expectSelectable(
  page: Page,
  x: number,
  y: number,
  timeout = 10_000,
): Promise<void> {
  await expect(async () => {
    await clickCanvas(page, x, y);
    await expect(page.getByTestId("context-toolbar")).toBeVisible({ timeout: 600 });
  }).toPass({ timeout, intervals: [250, 400, 600, 800] });
}
