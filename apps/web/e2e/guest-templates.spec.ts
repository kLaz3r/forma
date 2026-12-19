import { expect, test } from "@playwright/test";
import { closeDb, waitForPersistedElements } from "./db";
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

test("guest template deep link starts a seeded board without an account", async ({ page }) => {
  await page.goto("/guest/new?template=kanban");
  await expect(page.getByTestId("guest-start-form")).toBeVisible();
  await expect(page.getByTestId("guest-start-template-kanban")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByTestId("guest-start-name").fill("Guest Starter");
  await page.getByTestId("guest-start-submit").click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]+$/);
  await waitForCanvas(page);
  await expect(page.getByTestId("guest-badge")).toContainText("Guest Starter");
  const boardId = page.url().split("/boards/")[1] ?? "";
  const persisted = await waitForPersistedElements(boardId, (elements) => elements.length >= 3);
  expect(persisted.some((element) => element.type === "sticky")).toBe(true);
  expect(
    persisted.some(
      (element) => element.type === "text" && element.text.includes("Kanban"),
    ),
  ).toBe(true);
});

test("signed-in template deep link opens the create-board dialog with the template preselected", async ({
  page,
}) => {
  const account = await signUp(page, "Template Tester", "template");
  await createWorkspace(page, "Template Studio");
  await page.goto("/dashboard?newBoard=brainstorm");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByTestId("template-brainstorm")).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Board title").fill("Brainstorm E2E");
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]+$/);
  await waitForCanvas(page);
  const boardId = page.url().split("/boards/")[1] ?? "";
  const persisted = await waitForPersistedElements(
    boardId,
    (elements) => elements.length >= 3,
  );
  expect(persisted.some((element) => element.type === "sticky")).toBe(true);
  expect(account.email).toContain("@example.com");
});

test("account owner creates a guest link and a guest edits the board live", async ({
  browser,
}) => {
  const ownerContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  const guestPage = await guestContext.newPage();
  try {
    await signUp(ownerPage, "Owner Person", "guest-owner");
    await createWorkspace(ownerPage, "Guest Studio");
    const boardId = await createBoard(ownerPage, "Shared Guest Board");
    const boardUrl = ownerPage.url();

    await ownerPage.getByTestId("share-button").click();
    const dialog = ownerPage.getByTestId("share-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByTestId("invite-link-kind").selectOption("guest");
    await dialog.getByTestId("create-invite-link").click();
    const linkItem = dialog.getByTestId("invite-link-item").filter({ hasText: "Guest" }).first();
    await expect(linkItem).toBeVisible();
    const linkText = (await linkItem.innerText()).trim();
    const match = linkText.match(/\/guest\/([A-Za-z0-9_-]+)/);
    expect(match?.[1]).toBeTruthy();
    const token = match?.[1] as string;
    await ownerPage.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await guestPage.goto(`/guest/${token}`);
    await expect(guestPage.getByTestId("guest-join-form")).toBeVisible();
    await guestPage.getByTestId("guest-name-input").fill("Guesty McGuest");
    await guestPage.getByTestId("guest-join-submit").click();
    await expect(guestPage).toHaveURL(new RegExp(`/boards/${boardId}$`));
    await waitForCanvas(guestPage);
    await expect(guestPage.getByTestId("guest-badge")).toContainText("Guesty McGuest");

    await guestPage.getByTestId("tool-rectangle").click();
    await clickCanvas(guestPage, 360, 240);
    await waitForPersistedElements(boardId, (elements) => elements.length === 1);

    // The signed-in owner sees the guest's shape without reloading.
    await ownerPage.getByTestId("tool-select").click();
    await ownerPage.keyboard.press("Escape");
    await expect(ownerPage.getByTestId("context-toolbar")).toBeHidden();
    await expect(async () => {
      await clickCanvas(ownerPage, 450, 295);
      await expect(ownerPage.getByTestId("context-toolbar")).toBeVisible({ timeout: 600 });
    }).toPass({ timeout: 10_000, intervals: [250, 400, 600, 800] });
    expect(boardUrl).toContain(boardId);
  } finally {
    await ownerContext.close();
    await guestContext.close();
  }
});
