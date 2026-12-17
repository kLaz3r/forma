"use client";

import * as React from "react";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  Copy,
  Trash2,
} from "lucide-react";
import {
  estimateTextHeight,
  FILL_PALETTE,
  FONT_SIZES,
  patchElement,
  setElementStyle,
  STROKE_PALETTE,
  STROKE_STYLES,
  STROKE_WIDTHS,
  type CanvasElement,
  type ElementStyle,
  type StrokeStyle,
} from "@forma/canvas-core";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  applyStyleToSelection,
  changeSelectionZOrder,
  deleteSelectedElements,
  duplicateSelection,
} from "../actions";
import { useDocElements } from "../hooks/use-elements";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

const FILLABLE_TYPES = new Set(["rectangle", "ellipse", "diamond", "sticky"]);
const STROKE_WIDTH_LABELS: Record<number, string> = {
  1: "Thin · 1px",
  2: "Regular · 2px",
  4: "Bold · 4px",
  8: "Extra bold · 8px",
};

function Swatch({ color, className }: { color: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-block size-4 shrink-0 rounded-[5px] border border-zinc-300 shadow-inner",
        className,
      )}
      style={
        color === "transparent"
          ? {
              backgroundImage:
                "linear-gradient(135deg, transparent 44%, #DC2626 44%, #DC2626 56%, transparent 56%)",
            }
          : { backgroundColor: color }
      }
    />
  );
}

function ColorMenu({
  label,
  value,
  colors,
  onSelect,
  testId,
}: {
  label: string;
  value: string;
  colors: readonly string[];
  onSelect: (color: string) => void;
  testId: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 px-2 text-xs font-medium text-muted-foreground"
          aria-label={`${label} colour`}
          data-testid={testId}
        >
          <Swatch color={value} />
          <span className="hidden md:inline">{label}</span>
          <ChevronDown className="size-3 text-subtle-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto p-2">
        <DropdownMenuLabel className="px-1 pb-1.5 pt-0">{label}</DropdownMenuLabel>
        <div className="grid grid-cols-5 gap-1.5">
          {colors.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`${label} ${color}`}
              onClick={() => onSelect(color)}
              className={cn(
                "flex size-7 items-center justify-center rounded-md border bg-card transition-transform hover:scale-105",
                value === color ? "border-primary ring-2 ring-primary/30" : "border-border",
              )}
            >
              <Swatch color={color} className="size-[18px]" />
            </button>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ContextToolbar() {
  const runtime = useBoardRuntime();
  const selection = useCanvasStore((state) => state.selection);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const editingId = useCanvasStore((state) => state.editingId);
  const elements = useDocElements(runtime.doc);

  const selected = React.useMemo(
    () => elements.filter((element) => selection.has(element.id)),
    [elements, selection],
  );

  if (!canEdit || editingId !== null || selected.length === 0) return null;

  const representative = selected[0] as CanvasElement;
  const style = representative.style;
  const hasFillTarget = selected.some((element) => FILLABLE_TYPES.has(element.type));
  const hasTextTarget = selected.some(
    (element) => element.type === "text" || element.type === "sticky",
  );
  const hasStrokeTarget = selected.some((element) => element.type !== "text");
  const apply = (patch: Partial<ElementStyle>) => applyStyleToSelection(runtime, patch);

  const applyFontSize = (fontSize: number) => {
    runtime.history.stopCapturing();
    for (const element of selected) {
      setElementStyle(runtime.doc, element.id, { fontSize });
      if (element.type === "text") {
        patchElement(runtime.doc, element.id, {
          height: Math.max(
            fontSize * 1.3 + 8,
            estimateTextHeight(element.text || " ", fontSize, element.width),
          ),
        });
      }
    }
    runtime.history.stopCapturing();
    runtime.notifyLocalEdit();
  };

  return (
    <div
      role="toolbar"
      aria-label="Selection options"
      data-testid="context-toolbar"
      className="forma-rise absolute left-1/2 top-3 z-toolbar flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-0.5 rounded-xl border border-border bg-card/95 p-1.5 shadow-md backdrop-blur"
    >
      {hasFillTarget ? (
        <ColorMenu
          label="Fill"
          value={style.fill}
          colors={FILL_PALETTE}
          onSelect={(fill) => apply({ fill })}
          testId="style-fill"
        />
      ) : null}

      {hasStrokeTarget ? (
        <>
          <ColorMenu
            label="Stroke"
            value={style.stroke}
            colors={STROKE_PALETTE}
            onSelect={(stroke) => apply({ stroke })}
            testId="style-stroke"
          />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 px-2 text-xs font-medium text-muted-foreground"
                aria-label="Stroke width"
                data-testid="style-stroke-width"
              >
                <span className="inline-block w-4 border-t-2 border-foreground" />
                <span className="hidden lg:inline">{style.strokeWidth}px</span>
                <ChevronDown className="size-3 text-subtle-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Stroke width</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={String(style.strokeWidth)}
                onValueChange={(value) => apply({ strokeWidth: Number(value) })}
              >
                {STROKE_WIDTHS.map((width) => (
                  <DropdownMenuRadioItem key={width} value={String(width)}>
                    <span
                      className="mr-1 inline-block w-6 rounded-full bg-foreground"
                      style={{ height: Math.max(1, Math.min(width, 6)) }}
                    />
                    {STROKE_WIDTH_LABELS[width] ?? `${width}px`}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 px-2 text-xs font-medium capitalize text-muted-foreground"
                aria-label="Stroke style"
                data-testid="style-stroke-style"
              >
                <svg width="20" height="10" viewBox="0 0 20 10" aria-hidden="true">
                  <line
                    x1="1"
                    y1="5"
                    x2="19"
                    y2="5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeDasharray={
                      style.strokeStyle === "dashed"
                        ? "5 3"
                        : style.strokeStyle === "dotted"
                          ? "0.5 4"
                          : undefined
                    }
                  />
                </svg>
                <span className="hidden lg:inline">{style.strokeStyle}</span>
                <ChevronDown className="size-3 text-subtle-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Stroke style</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={style.strokeStyle}
                onValueChange={(value) => apply({ strokeStyle: value as StrokeStyle })}
              >
                {STROKE_STYLES.map((strokeStyle) => (
                  <DropdownMenuRadioItem key={strokeStyle} value={strokeStyle} className="capitalize">
                    <svg width="24" height="10" viewBox="0 0 24 10" aria-hidden="true">
                      <line
                        x1="1"
                        y1="5"
                        x2="23"
                        y2="5"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeDasharray={
                          strokeStyle === "dashed"
                            ? "6 4"
                            : strokeStyle === "dotted"
                              ? "0.5 5"
                              : undefined
                        }
                      />
                    </svg>
                    {strokeStyle}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      ) : null}

      {hasTextTarget ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 px-2 text-xs font-medium text-muted-foreground"
              aria-label="Font size"
              data-testid="style-font-size"
            >
              <span className="text-[13px] font-semibold">Aa</span>
              <span className="hidden lg:inline">{style.fontSize}px</span>
              <ChevronDown className="size-3 text-subtle-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Font size</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={String(style.fontSize)}
              onValueChange={(value) => applyFontSize(Number(value))}
            >
              {FONT_SIZES.map((size) => (
                <DropdownMenuRadioItem key={size} value={String(size)}>
                  {size}px
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      <div className="mx-0.5 h-6 w-px bg-border" aria-hidden="true" />

      <SimpleTooltip label="Bring to front">
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label="Bring to front"
          onClick={() => changeSelectionZOrder(runtime, "front")}
        >
          <ArrowUpToLine />
        </Button>
      </SimpleTooltip>
      <SimpleTooltip label="Send to back">
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label="Send to back"
          onClick={() => changeSelectionZOrder(runtime, "back")}
        >
          <ArrowDownToLine />
        </Button>
      </SimpleTooltip>
      <SimpleTooltip label="Duplicate (Ctrl/⌘ D)">
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label="Duplicate selection"
          onClick={() => duplicateSelection(runtime)}
        >
          <Copy />
        </Button>
      </SimpleTooltip>
      <SimpleTooltip label="Delete (Del)">
        <Button
          variant="destructive-ghost"
          size="icon-sm"
          aria-label="Delete selection"
          data-testid="delete-selection"
          onClick={() => deleteSelectedElements(runtime)}
        >
          <Trash2 />
        </Button>
      </SimpleTooltip>
    </div>
  );
}
