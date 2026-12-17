/**
 * Benchmarks the pure canvas engine (no browser): document materialisation,
 * bounds/lookup for connectors, marquee hit-testing and the cost of a single
 * move commit propagated to a second replica (what happens on each throttled
 * drag commit).
 *
 *   pnpm --filter @forma/web bench
 */
import * as Y from "yjs";
import {
  createConnectorElement,
  createElements,
  createLocalHistory,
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
    const element = createShapeElement(type, {
      id: `shape-${i}`,
      x: col * 220 + (row % 2) * 30,
      y: row * 160,
      z: `z${String(i).padStart(4, "0")}`,
      width: 160,
      height: 100,
    });
    shapes.push(element);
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

function bench(label: string, iterations: number, fn: () => void): void {
  for (let i = 0; i < Math.min(5, iterations); i += 1) fn(); // warm-up
  const started = performance.now();
  for (let i = 0; i < iterations; i += 1) fn();
  const total = performance.now() - started;
  const avg = total / iterations;
  console.log(
    `  ${label.padEnd(46)} ${avg >= 1 ? `${avg.toFixed(2)} ms` : `${(avg * 1000).toFixed(1)} µs`} / op  (${iterations} runs)`,
  );
}

const sizes = [100, 300, 500];
console.log("Forma canvas-core benchmark");
console.log(`Node ${process.version} · ${process.platform}/${process.arch}\n`);

for (const count of sizes) {
  const doc = buildDocument(count);
  const elements = materializeElements(doc);
  console.log(`${elements.length} elements (shapes, stickies, connectors)`);

  bench("materializeElements (read + validate all)", 50, () => {
    materializeElements(doc);
  });

  bench("lookupFromElements + getElementsBounds", 50, () => {
    const list = materializeElements(doc);
    const lookup = lookupFromElements(list);
    getElementsBounds(list, lookup);
  });

  bench("marqueeHits (viewport-sized query)", 50, () => {
    const list = materializeElements(doc);
    marqueeHits(list, { x: 200, y: 100, width: 900, height: 600 }, lookupFromElements(list));
  });

  // Move commit propagated to a second replica (drag commit path).
  const replica = new Y.Doc();
  Y.applyUpdate(replica, Y.encodeStateAsUpdate(doc));
  doc.on("update", (update: Uint8Array) => {
    Y.applyUpdate(replica, update);
  });
  const shapeIds = elements.filter((element) => element.type === "rectangle").slice(0, 20).map((element) => element.id);
  let tick = 0;
  bench("move commit + propagate to replica (1 element)", 200, () => {
    tick += 1;
    const id = shapeIds[tick % shapeIds.length] as string;
    moveElements(doc, [{ id, x: 100 + tick, y: 200 + (tick % 50) }]);
  });

  bench("style commit + propagate (1 element)", 100, () => {
    tick += 1;
    const id = shapeIds[tick % shapeIds.length] as string;
    setElementStyle(doc, id, { fill: tick % 2 === 0 ? "#DBEAFE" : "#FEE2E2" });
  });

  bench("encode full state (persist payload)", 20, () => {
    Y.encodeStateAsUpdate(doc);
  });
  const encoded = Y.encodeStateAsUpdate(doc);
  bench("apply full state to a fresh replica (load)", 20, () => {
    const fresh = new Y.Doc();
    Y.applyUpdate(fresh, encoded);
    fresh.destroy();
  });

  // Undo stack of local moves stays responsive.
  const historyDoctor = new Y.Doc();
  Y.applyUpdate(historyDoctor, encoded);
  const history = createLocalHistory(historyDoctor);
  bench("local move + undo (history overhead)", 50, () => {
    moveElements(historyDoctor, [{ id: shapeIds[0] as string, x: 500, y: 500 }]);
    history.undo();
  });
  history.destroy();
  console.log("");
}

console.log(
  `Memory: rss ${(process.memoryUsage().rss / 1024 / 1024).toFixed(1)} MB, heapUsed ${(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1)} MB`,
);
