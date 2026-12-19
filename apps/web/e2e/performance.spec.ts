import { expect, test } from "@playwright/test";
import {
  createShapeElement,
  createStickyElement,
  type CanvasElement,
} from "@forma/canvas-core";
import { closeDb, seedBoardWithElements, waitForPersistedElements } from "./db";
import {
  createWorkspace,
  dragOnCanvas,
  signUp,
  waitForCanvas,
} from "./helpers";

test.afterAll(async () => {
  await closeDb();
});

function buildElements(count: number): CanvasElement[] {
  const elements: CanvasElement[] = [];
  for (let index = 0; index < count; index += 1) {
    const col = index % 16;
    const row = Math.floor(index / 16);
    if (index % 10 === 0) {
      elements.push(
        createStickyElement({
          id: `perf-sticky-${index}`,
          x: col * 220,
          y: row * 170,
          z: `z${String(index).padStart(4, "0")}`,
          text: `Note ${index}`,
        }),
      );
    } else {
      elements.push(
        createShapeElement(index % 3 === 0 ? "ellipse" : "rectangle", {
          id: `perf-shape-${index}`,
          x: col * 220,
          y: row * 170,
          z: `z${String(index).padStart(4, "0")}`,
          width: 160,
          height: 100,
        }),
      );
    }
  }
  // Put one shape at a known viewport position for the interaction budget.
  elements.push(
    createShapeElement("rectangle", {
      id: "perf-known",
      x: 200,
      y: 200,
      z: "zzzz",
      width: 160,
      height: 100,
    }),
  );
  return elements;
}

test("performance: a 500-element board loads and stays interactive within budget", async ({
  page,
}) => {
  const account = await signUp(page, "Perf Tester", "perf");
  const workspaceId = await createWorkspace(page, "Perf Studio");
  const boardId = await seedBoardWithElements({
    workspaceId,
    userEmail: account.email,
    title: "Large Board",
    elements: buildElements(500),
  });

  const loadStarted = Date.now();
  await page.goto(`/boards/${boardId}`);
  await waitForCanvas(page);
  const loadMs = Date.now() - loadStarted;
  console.log(`[perf] 500-element board interactive in ${loadMs} ms`);
  expect(loadMs).toBeLessThan(20_000);

  // Interaction budget: select and drag a known shape with 500 elements mounted.
  await page.getByTestId("tool-select").click();
  await expect(async () => {
    await page.mouse.click(
      (await page.getByTestId("canvas-container").boundingBox())!.x + 280,
      (await page.getByTestId("canvas-container").boundingBox())!.y + 250,
    );
    await expect(page.getByTestId("context-toolbar")).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 8_000, intervals: [200, 350, 500] });
  const dragStarted = Date.now();
  await dragOnCanvas(page, { x: 280, y: 250 }, { x: 420, y: 320 });
  const dragMs = Date.now() - dragStarted;
  console.log(`[perf] drag gesture on 500-element board took ${dragMs} ms`);
  expect(dragMs).toBeLessThan(8_000);

  await waitForPersistedElements(boardId, (elements) => {
    const known = elements.find((element) => element.id === "perf-known");
    return known !== undefined && known.type !== "connector" && known.x > 250;
  });
});
