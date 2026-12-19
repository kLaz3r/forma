/**
 * CI performance budget for the pure canvas engine. Builds a 500-element
 * document, measures the hot operations and fails if any exceeds its budget.
 * Budgets are deliberately generous to avoid flakiness on shared CI runners
 * while still catching accidental O(n²) regressions or main-thread stalls.
 *
 *   pnpm --filter @forma/web bench:budget
 */
import * as Y from "yjs";
import {
  createConnectorElement,
  createElements,
  createShapeElement,
  createStickyElement,
  getElementsBounds,
  lookupFromElements,
  marqueeHits,
  materializeElements,
  moveElements,
  setElementStyle,
  type CanvasElement,
} from "@forma/canvas-core";

const BUDGET_MS = {
  materialize500: 80,
  bounds500: 80,
  marquee500: 80,
  moveCommit: 15,
  styleCommit: 15,
  encode500: 200,
  load500: 400,
} as const;

function buildDocument(count: number): Y.Doc {
  const doc = new Y.Doc();
  const shapes: CanvasElement[] = [];
  const shapesCount = Math.floor(count * 0.78);
  const stickyCount = Math.floor(count * 0.12);
  const connectorCount = count - shapesCount - stickyCount;
  for (let i = 0; i < shapesCount; i += 1) {
    const col = i % 20;
    const row = Math.floor(i / 20);
    const type = i % 3 === 0 ? "rectangle" : i % 3 === 1 ? "ellipse" : "diamond";
    shapes.push(
      createShapeElement(type, {
        id: `shape-${i}`,
        x: col * 220 + (row % 2) * 30,
        y: row * 160,
        z: `z${String(i).padStart(4, "0")}`,
        width: 160,
        height: 100,
      }),
    );
  }
  for (let i = 0; i < stickyCount; i += 1) {
    const col = i % 12;
    const row = Math.floor(i / 12);
    shapes.push(
      createStickyElement({
        id: `sticky-${i}`,
        x: 4600 + col * 210,
        y: row * 210,
        z: `z${String(shapesCount + i).padStart(4, "0")}`,
        text: `Sticky note number ${i}\nwith a second line of text`,
      }),
    );
  }
  for (let i = 0; i < connectorCount; i += 1) {
    shapes.push(
      createConnectorElement({
        id: `connector-${i}`,
        z: `z${String(shapesCount + stickyCount + i).padStart(4, "0")}`,
        start: { elementId: `shape-${i % shapesCount}`, x: 0, y: 0 },
        end: { elementId: `shape-${(i * 7 + 3) % shapesCount}`, x: 0, y: 0 },
      }),
    );
  }
  createElements(doc, shapes);
  return doc;
}

function measure(label: string, budget: number, fn: () => void, iterations = 10): number {
  for (let i = 0; i < 3; i += 1) fn();
  const started = performance.now();
  for (let i = 0; i < iterations; i += 1) fn();
  const avg = (performance.now() - started) / iterations;
  const passed = avg <= budget;
  console.log(
    `${passed ? "PASS" : "FAIL"} ${label.padEnd(28)} ${avg.toFixed(2)} ms (budget ${budget} ms)`,
  );
  return passed ? 0 : 1;
}

const doc = buildDocument(500);
const elements = materializeElements(doc);
const lookup = lookupFromElements(elements);
const state = Y.encodeStateAsUpdate(doc);

let failures = 0;
console.log("Forma canvas-core performance budget (500 elements)");
failures += measure("materializeElements", BUDGET_MS.materialize500, () => {
  materializeElements(doc);
});
failures += measure("getElementsBounds", BUDGET_MS.bounds500, () => {
  getElementsBounds(elements, lookup);
});
failures += measure("marqueeHits", BUDGET_MS.marquee500, () => {
  marqueeHits(elements, { x: 0, y: 0, width: 2000, height: 1200 }, lookup);
});
failures += measure("move commit (1 element)", BUDGET_MS.moveCommit, () => {
  const target = elements.find((element) => element.type === "rectangle");
  if (target && target.type === "rectangle") {
    moveElements(doc, [{ id: target.id, x: target.x + 1, y: target.y + 1 }]);
  }
});
failures += measure("style commit (1 element)", BUDGET_MS.styleCommit, () => {
  const target = elements.find((element) => element.type === "rectangle");
  if (target) setElementStyle(doc, target.id, { opacity: 0.9 });
});
failures += measure("encode full state", BUDGET_MS.encode500, () => {
  Y.encodeStateAsUpdate(doc);
});
failures += measure("load full state", BUDGET_MS.load500, () => {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, state);
  materializeElements(copy);
  copy.destroy();
});

if (failures > 0) {
  console.error(`\n${failures} performance budget(s) exceeded.`);
  process.exit(1);
}
console.log("\nAll performance budgets passed.");
