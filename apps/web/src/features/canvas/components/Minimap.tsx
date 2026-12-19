"use client";

import * as React from "react";
import {
  createLookup,
  getCanvasPalette,
  getElementBounds,
  mapCanvasColor,
  resolveConnectorPoints,
  sampleConnectorRoute,
  sortForRender,
  visibleWorldRect,
  type Rect,
} from "@forma/canvas-core";
import { useTheme } from "@/components/theme-provider";
import { useThrottledDocElements } from "../hooks/use-elements";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

const WIDTH = 176;
const HEIGHT = 120;

/** Overview of the board with a draggable viewport indicator. */
export function Minimap() {
  const runtime = useBoardRuntime();
  const { theme } = useTheme();
  const palette = getCanvasPalette(theme);
  // Minimap is a secondary overview: throttle updates so rapid edits don't
  // trigger a full document materialisation on every keystroke/commit.
  const elements = useThrottledDocElements(runtime.doc, 250);
  const viewport = useCanvasStore((state) => state.viewport);
  const stageSize = useCanvasStore((state) => state.stageSize);
  const svgRef = React.useRef<SVGSVGElement>(null);
  const draggingRef = React.useRef(false);
  const dragOffsetRef = React.useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  React.useEffect(() => {
    const stop = () => {
      draggingRef.current = false;
    };
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  const visible = visibleWorldRect(viewport, stageSize);
  const lookup = React.useMemo(() => createLookup(elements), [elements]);
  const orderedElements = React.useMemo(() => sortForRender(elements), [elements]);
  const world = React.useMemo<Rect>(() => {
    let minX = visible.x;
    let minY = visible.y;
    let maxX = visible.x + visible.width;
    let maxY = visible.y + visible.height;
    for (const element of elements) {
      if (element.hidden) continue;
      const bounds = getElementBounds(element, lookup);
      minX = Math.min(minX, bounds.x);
      minY = Math.min(minY, bounds.y);
      maxX = Math.max(maxX, bounds.x + bounds.width);
      maxY = Math.max(maxY, bounds.y + bounds.height);
    }
    const margin = Math.max(1, maxX - minX, maxY - minY) * 0.04;
    return {
      x: minX - margin,
      y: minY - margin,
      width: Math.max(1, maxX - minX + margin * 2),
      height: Math.max(1, maxY - minY + margin * 2),
    };
  }, [elements, lookup, visible]);

  const scale = Math.min(WIDTH / world.width, HEIGHT / world.height);
  const offsetX = (WIDTH - world.width * scale) / 2;
  const offsetY = (HEIGHT - world.height * scale) / 2;
  const toMini = (x: number, y: number) => ({
    x: offsetX + (x - world.x) * scale,
    y: offsetY + (y - world.y) * scale,
  });

  const pointFromEvent = (event: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const px = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const py = ((event.clientY - rect.top) / rect.height) * HEIGHT;
    return {
      x: world.x + (px - offsetX) / scale,
      y: world.y + (py - offsetY) / scale,
    };
  };

  const centerOn = (point: { x: number; y: number }) => {
    const state = useCanvasStore.getState();
    if (state.stageSize.width <= 0 || state.stageSize.height <= 0) return;
    const target = {
      x: point.x - dragOffsetRef.current.dx,
      y: point.y - dragOffsetRef.current.dy,
    };
    state.setViewport({
      ...state.viewport,
      x: state.stageSize.width / 2 - target.x * state.viewport.scale,
      y: state.stageSize.height / 2 - target.y * state.viewport.scale,
    });
  };

  const viewportTopLeft = toMini(visible.x, visible.y);
  const viewportWidth = visible.width * scale;
  const viewportHeight = visible.height * scale;

  return (
    <div
      data-testid="minimap"
      className="absolute bottom-3 right-3 z-toolbar origin-bottom-right scale-[0.72] overflow-hidden rounded-xl border border-border bg-card/95 p-1 shadow-md backdrop-blur sm:bottom-4 sm:right-4 sm:scale-100"
      aria-label="Board minimap"
    >
      <svg
        ref={svgRef}
        width={WIDTH}
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="block cursor-crosshair touch-none rounded-lg bg-canvas"
        role="img"
        aria-label="Minimap overview"
        onPointerDown={(event) => {
          const point = pointFromEvent(event);
          if (!point) return;
          event.preventDefault();
          const insideViewport =
            point.x >= visible.x &&
            point.x <= visible.x + visible.width &&
            point.y >= visible.y &&
            point.y <= visible.y + visible.height;
          if (insideViewport) {
            dragOffsetRef.current = {
              dx: point.x - (visible.x + visible.width / 2),
              dy: point.y - (visible.y + visible.height / 2),
            };
          } else {
            dragOffsetRef.current = { dx: 0, dy: 0 };
            centerOn(point);
          }
          draggingRef.current = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!draggingRef.current) return;
          const point = pointFromEvent(event);
          if (point) centerOn(point);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        {orderedElements.map((element) => {
          if (element.hidden) return null;
          if (element.type === "connector") {
            const { start, end } = resolveConnectorPoints(element, lookup);
            const route = sampleConnectorRoute(start, end, element.routing);
            const points = route
              .map((point) => {
                const mini = toMini(point.x, point.y);
                return `${mini.x.toFixed(2)},${mini.y.toFixed(2)}`;
              })
              .join(" ");
            return (
              <polyline
                key={element.id}
                points={points}
                fill="none"
                stroke={
                  element.style.stroke === "transparent"
                    ? palette.minimapStroke
                    : mapCanvasColor(element.style.stroke, theme)
                }
                strokeWidth={1.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.7}
              />
            );
          }
          const bounds = getElementBounds(element, lookup);
          const topLeft = toMini(bounds.x, bounds.y);
          const fill =
            element.style.fill !== "transparent"
              ? mapCanvasColor(element.style.fill, theme)
              : element.style.stroke !== "transparent"
                ? mapCanvasColor(element.style.stroke, theme)
                : palette.minimapFallback;
          return (
            <rect
              key={element.id}
              x={topLeft.x}
              y={topLeft.y}
              width={Math.max(1.5, bounds.width * scale)}
              height={Math.max(1.5, bounds.height * scale)}
              rx={
                element.type === "ellipse"
                  ? Math.min(bounds.width, bounds.height) * scale * 0.5
                  : 1.5
              }
              fill={
                element.type === "frame"
                  ? palette.minimapFallback
                  : fill
              }
              fillOpacity={element.type === "frame" ? 0.22 : undefined}
              stroke={palette.minimapStroke}
              strokeWidth={0.5}
              opacity={0.8}
            />
          );
        })}
        <rect
          data-testid="minimap-viewport"
          x={viewportTopLeft.x}
          y={viewportTopLeft.y}
          width={Math.max(2, viewportWidth)}
          height={Math.max(2, viewportHeight)}
          fill={palette.minimapViewportFill}
          stroke={palette.minimapViewportStroke}
          strokeWidth={1.5}
          pointerEvents="none"
        />
      </svg>
    </div>
  );
}
