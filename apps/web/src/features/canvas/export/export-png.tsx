"use client";

import * as React from "react";
import { createRoot } from "react-dom/client";
import { Group, Layer, Rect, Stage } from "react-konva";
import type Konva from "konva";
import {
  compareByZ,
  expandRect,
  getElementsBounds,
  lookupFromElements,
  type CanvasElement,
  type ElementLookup,
  type Rect as WorldRect,
} from "@forma/canvas-core";
import { slugify } from "@/lib/utils";
import { ElementContent } from "../components/ElementContent";
import { boxNodeGeometry } from "../lib/node-transform";
import { downloadUrl } from "./download";

const EXPORT_PADDING = 40;
const EMPTY_EXPORT_SIZE = { width: 800, height: 600 };
const MAX_PIXEL_DIMENSION = 8192;

function ExportStage({
  elements,
  lookup,
  region,
  width,
  height,
  onStage,
}: {
  elements: readonly CanvasElement[];
  lookup: ElementLookup;
  region: WorldRect;
  width: number;
  height: number;
  onStage: (stage: Konva.Stage) => void;
}) {
  const stageRef = React.useRef<Konva.Stage>(null);
  React.useEffect(() => {
    if (stageRef.current) onStage(stageRef.current);
  }, [onStage]);

  return (
    <Stage ref={stageRef} width={width} height={height}>
      <Layer>
        <Rect x={0} y={0} width={width} height={height} fill="#FFFFFF" />
        <Group x={-region.x} y={-region.y}>
          {elements.map((element) => {
            if (element.type === "connector") {
              return (
                <Group key={element.id} opacity={element.style.opacity}>
                  <ElementContent element={element} lookup={lookup} />
                </Group>
              );
            }
            const geometry = boxNodeGeometry(element);
            return (
              <Group
                key={element.id}
                x={geometry.x}
                y={geometry.y}
                offsetX={geometry.offsetX}
                offsetY={geometry.offsetY}
                rotation={geometry.rotation}
                opacity={element.style.opacity}
              >
                <ElementContent element={element} lookup={lookup} />
              </Group>
            );
          })}
        </Group>
      </Layer>
    </Stage>
  );
}

export interface ExportResult {
  width: number;
  height: number;
  elementCount: number;
}

/**
 * Renders the board contents offscreen with the same Konva components used on
 * the canvas (no UI chrome) and downloads a PNG sized to the content bounds.
 * Empty boards export a clean 800×600 blank image.
 */
export async function exportBoardToPng(
  elements: readonly CanvasElement[],
  title: string,
): Promise<ExportResult> {
  const sorted = [...elements].sort(compareByZ);
  const lookup = lookupFromElements(sorted);
  const bounds = getElementsBounds(sorted, lookup);
  const region: WorldRect = bounds
    ? expandRect(bounds, EXPORT_PADDING)
    : { x: 0, y: 0, width: EMPTY_EXPORT_SIZE.width, height: EMPTY_EXPORT_SIZE.height };
  const width = Math.max(1, Math.ceil(region.width));
  const height = Math.max(1, Math.ceil(region.height));

  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  Object.assign(container.style, {
    position: "fixed",
    left: "-100000px",
    top: "0",
    pointerEvents: "none",
  });
  document.body.appendChild(container);
  const root = createRoot(container);

  let resolveStage: (stage: Konva.Stage) => void = () => undefined;
  const stagePromise = new Promise<Konva.Stage>((resolve) => {
    resolveStage = resolve;
  });

  try {
    root.render(
      <ExportStage
        elements={sorted}
        lookup={lookup}
        region={region}
        width={width}
        height={height}
        onStage={(stage) => resolveStage(stage)}
      />,
    );
    const stage = await stagePromise;
    // Let Konva finish painting before reading the canvas back.
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    const pixelRatio = Math.min(2, Math.max(0.25, MAX_PIXEL_DIMENSION / Math.max(width, height)));
    const dataUrl = stage.toDataURL({ pixelRatio, mimeType: "image/png" });
    downloadUrl(dataUrl, `${slugify(title)}.png`);
    return {
      width: Math.round(width * pixelRatio),
      height: Math.round(height * pixelRatio),
      elementCount: sorted.length,
    };
  } finally {
    root.unmount();
    container.remove();
  }
}
