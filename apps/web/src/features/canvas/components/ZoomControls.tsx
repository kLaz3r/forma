"use client";

import { Magnet, Maximize2, Minus, PencilRuler, Plus, RotateCcw } from "lucide-react";
import {
  fitBounds,
  getElementsBounds,
  lookupFromElements,
  materializeElements,
  resetViewport,
  zoomAt,
  zoomBy,
} from "@forma/canvas-core";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

export function ZoomControls() {
  const runtime = useBoardRuntime();
  const viewport = useCanvasStore((state) => state.viewport);
  const stageSize = useCanvasStore((state) => state.stageSize);
  const setViewport = useCanvasStore((state) => state.setViewport);
  const snapToGrid = useCanvasStore((state) => state.snapToGrid);
  const setSnapToGrid = useCanvasStore((state) => state.setSnapToGrid);
  const sketchRendering = useCanvasStore((state) => state.sketchRendering);
  const setSketchRendering = useCanvasStore((state) => state.setSketchRendering);

  const center = { x: stageSize.width / 2, y: stageSize.height / 2 };

  const zoomStep = (factor: number) => {
    setViewport(zoomBy(viewport, center, factor));
  };

  const resetZoom = () => {
    setViewport(zoomAt(viewport, center, 1));
  };

  const fitContent = () => {
    const elements = materializeElements(runtime.doc);
    const bounds = getElementsBounds(elements, lookupFromElements(elements));
    setViewport(fitBounds(bounds, stageSize, { padding: 80, maxScale: 1 }));
  };

  const resetView = () => {
    setViewport(resetViewport());
  };

  return (
    <div
      data-testid="zoom-controls"
      className="absolute bottom-3 left-3 z-toolbar flex items-center gap-0.5 rounded-xl border border-border bg-card/95 p-1 shadow-md backdrop-blur sm:bottom-4 sm:left-4"
    >
      <SimpleTooltip label="Zoom out">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom out"
          data-testid="zoom-out"
          onClick={() => zoomStep(1 / 1.25)}
          className="text-muted-foreground"
        >
          <Minus />
        </Button>
      </SimpleTooltip>
      <SimpleTooltip label="Reset zoom to 100%">
        <button
          type="button"
          onClick={resetZoom}
          data-testid="zoom-percentage"
          className="h-8 min-w-[3.25rem] rounded-sm px-1.5 text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-surface-muted"
        >
          {Math.round(viewport.scale * 100)}%
        </button>
      </SimpleTooltip>
      <SimpleTooltip label="Zoom in">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom in"
          data-testid="zoom-in"
          onClick={() => zoomStep(1.25)}
          className="text-muted-foreground"
        >
          <Plus />
        </Button>
      </SimpleTooltip>
      <div className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
      <SimpleTooltip label="Fit content to screen">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Fit content"
          data-testid="zoom-fit"
          onClick={fitContent}
          className="text-muted-foreground"
        >
          <Maximize2 />
        </Button>
      </SimpleTooltip>
      <SimpleTooltip label="Reset view">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Reset view"
          onClick={resetView}
          className="text-muted-foreground"
        >
          <RotateCcw />
        </Button>
      </SimpleTooltip>
      <div className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
      <SimpleTooltip label={snapToGrid ? "Snap to grid: on" : "Snap to grid: off"}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Toggle snap to grid"
          aria-pressed={snapToGrid}
          data-testid="toggle-snap"
          onClick={() => setSnapToGrid(!snapToGrid)}
          className={snapToGrid ? "bg-primary-soft text-primary-soft-foreground" : "text-muted-foreground"}
        >
          <Magnet />
        </Button>
      </SimpleTooltip>
      <SimpleTooltip label={sketchRendering ? "Sketch rendering: on" : "Sketch rendering: off"}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Toggle sketch rendering"
          aria-pressed={sketchRendering}
          data-testid="toggle-sketch"
          onClick={() => setSketchRendering(!sketchRendering)}
          className={
            sketchRendering
              ? "bg-primary-soft text-primary-soft-foreground"
              : "text-muted-foreground"
          }
        >
          <PencilRuler />
        </Button>
      </SimpleTooltip>
    </div>
  );
}
