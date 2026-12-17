import { readFileSync, statSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { closeDb, waitForPersistedElements } from "./db";
import {
  clickCanvas,
  createBoard,
  createWorkspace,
  dragOnCanvas,
  signUp,
  waitForCanvas,
} from "./helpers";

test.afterAll(async () => {
  await closeDb();
});

test("user workflow: register, create workspace and board, add objects, refresh and persist", async ({
  page,
}) => {
  await signUp(page, "Ada Lovelace", "workflow");
  await createWorkspace(page, "E2E Studio");
  const boardId = await createBoard(page, "Roadmap E2E");

  // 1. Rectangle (click with the rectangle tool creates a default-sized shape)
  await page.getByTestId("tool-rectangle").click();
  await clickCanvas(page, 320, 220);
  await expect(page.getByTestId("context-toolbar")).toBeVisible();
  // The picked tool stays active after drawing so multiple shapes can be added.
  await expect(page.getByTestId("tool-rectangle")).toHaveAttribute("aria-pressed", "true");

  // 2. Sticky note with text
  await page.getByTestId("tool-sticky").click();
  await clickCanvas(page, 580, 200);
  const editor = page.getByTestId("canvas-text-editor");
  await expect(editor).toBeVisible();
  await editor.fill("Hello Forma");
  await editor.press("Escape");
  await expect(editor).toBeHidden();

  // 3. Text element
  await page.getByTestId("tool-text").click();
  await clickCanvas(page, 320, 430);
  const textEditor = page.getByTestId("canvas-text-editor");
  await expect(textEditor).toBeVisible();
  await textEditor.fill("Sprint notes");
  await textEditor.press("Escape");
  await expect(textEditor).toBeHidden();

  // 4. Connector from the rectangle to the sticky note
  await page.getByTestId("tool-connector").click();
  await dragOnCanvas(page, { x: 410, y: 275 }, { x: 670, y: 290 });
  await expect(page.getByTestId("context-toolbar")).toBeVisible();

  // 5. Move the sticky note with the select tool
  await page.getByTestId("tool-select").click();
  await clickCanvas(page, 670, 300);
  await dragOnCanvas(page, { x: 670, y: 300 }, { x: 700, y: 330 });

  // Everything is persisted and acknowledged
  const persisted = await waitForPersistedElements(
    boardId,
    (elements) =>
      elements.length === 4 &&
      elements.some((element) => element.type === "sticky" && element.text === "Hello Forma") &&
      elements.some((element) => element.type === "text" && element.text === "Sprint notes"),
  );
  expect(persisted.map((element) => element.type).sort()).toEqual([
    "connector",
    "rectangle",
    "sticky",
    "text",
  ]);
  const sticky = persisted.find((element) => element.type === "sticky");
  expect(sticky ? sticky.x : 0).toBeGreaterThan(590);
  for (const element of persisted) {
    expect(element.style.fill.length).toBeGreaterThan(0);
  }
  await expect(page.getByTestId("save-status")).toContainText("Saved", { timeout: 15_000 });

  // Refresh: the board reloads from the persisted document and stays interactive
  await page.reload();
  await waitForCanvas(page);
  await clickCanvas(page, 410, 275);
  await expect(page.getByTestId("context-toolbar")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("context-toolbar")).toBeHidden();

  // Export as PNG: content-sized, no UI chrome
  const [png] = await Promise.all([
    page.waitForEvent("download"),
    (async () => {
      await page.getByTestId("export-menu").click();
      await page.getByRole("menuitem", { name: "Export as PNG" }).click();
    })(),
  ]);
  expect(png.suggestedFilename()).toBe("roadmap-e2e.png");
  const pngPath = await png.path();
  expect(pngPath).toBeTruthy();
  const pngBytes = readFileSync(pngPath as string);
  expect(pngBytes.byteLength).toBeGreaterThan(1000);
  // PNG signature + IHDR dimensions
  expect(Array.from(pngBytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const pngWidth = pngBytes.readUInt32BE(16);
  const pngHeight = pngBytes.readUInt32BE(20);
  // Content spans roughly x 320..790 and y 220..470 world px at 2x device ratio.
  expect(pngWidth).toBeGreaterThan(900);
  expect(pngWidth).toBeLessThan(1600);
  expect(pngHeight).toBeGreaterThan(500);
  expect(pngHeight).toBeLessThan(1000);
  expect(pngWidth).toBeGreaterThan(pngHeight);

  // Export as SVG
  const [svg] = await Promise.all([
    page.waitForEvent("download"),
    (async () => {
      await page.getByTestId("export-menu").click();
      await page.getByRole("menuitem", { name: "Export as SVG" }).click();
    })(),
  ]);
  expect(svg.suggestedFilename()).toBe("roadmap-e2e.svg");
  const svgPath = await svg.path();
  expect(svgPath).toBeTruthy();
  expect(statSync(svgPath as string).size).toBeGreaterThan(500);
  const svgText = readFileSync(svgPath as string, "utf8");
  expect(svgText).toContain("<svg");
  expect(svgText).toContain("Hello");
  expect(svgText).toContain("Sprint notes");

  // Rename the board inline from the top bar
  await page.getByTestId("board-title").click();
  await page.getByTestId("board-title-input").fill("Roadmap v2");
  await page.getByTestId("board-title-input").press("Enter");
  await expect(page.getByTestId("board-title")).toHaveText("Roadmap v2");
  await page.reload();
  await waitForCanvas(page);
  await expect(page.getByTestId("board-title")).toHaveText("Roadmap v2");

  // Dashboard shows the board with its updated title and role
  await page.goto("/dashboard");
  await expect(page.getByTestId("board-card").filter({ hasText: "Roadmap v2" })).toBeVisible();
});
