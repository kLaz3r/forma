"use client";

import * as React from "react";
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalJustifyCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  BoxSelect,
  ChevronDown,
  Copy,
  Crop,
  Frame,
  Group,
  Italic,
  Lock,
  LockOpen,
  PackagePlus,
  RotateCcw,
  Trash2,
  Underline,
  Ungroup,
} from "lucide-react";
import {
  estimateTextHeight,
  FILL_PALETTE,
  FONT_SIZES,
  getConnectorMarker,
  isImageCropped,
  mapCanvasColor,
  OPACITY_OPTIONS,
  patchElement,
  resetImageCrop,
  setElementStyle,
  STROKE_PALETTE,
  STROKE_STYLES,
  STROKE_WIDTHS,
  TEXT_PALETTE,
  type CanvasElement,
  type ConnectorElement,
  type ConnectorMarker,
  type ConnectorRouting,
  type ElementPatch,
  type ElementStyle,
  type FrameElement,
  type ImageElement,
  type StrokeStyle,
} from "@forma/canvas-core";
import { useTheme } from "@/components/theme-provider";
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
  alignSelection,
  applyStyleToSelection,
  changeSelectionZOrder,
  createFrameFromSelection,
  deleteSelectedElements,
  distributeSelection,
  duplicateSelection,
  groupSelection,
  selectFrameContents,
  setSelectionLocked,
  ungroupSelection,
} from "../actions";
import { useDocElements } from "../hooks/use-elements";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

const FILLABLE_TYPES = new Set(["rectangle", "ellipse", "diamond", "sticky"]);
const CONNECTOR_MARKERS: ReadonlyArray<{ value: ConnectorMarker; label: string }> = [
  { value: "none", label: "None" },
  { value: "arrow", label: "Arrow" },
  { value: "triangle", label: "Triangle" },
  { value: "circle", label: "Dot" },
  { value: "diamond", label: "Diamond" },
  { value: "bar", label: "Bar" },
];
const STROKE_WIDTH_LABELS: Record<number, string> = {
  1: "Thin · 1px",
  2: "Regular · 2px",
  4: "Bold · 4px",
  8: "Extra bold · 8px",
};

function Swatch({ color, className }: { color: string; className?: string }) {
  const { theme } = useTheme();
  const displayColor = color === "transparent" ? color : mapCanvasColor(color, theme);
  return (
    <span
      className={cn(
        "inline-block size-4 shrink-0 rounded-[5px] border border-border-strong shadow-inner",
        className,
      )}
      style={
        color === "transparent"
          ? {
              backgroundImage:
                "linear-gradient(135deg, transparent 44%, #DC2626 44%, #DC2626 56%, transparent 56%)",
            }
          : { backgroundColor: displayColor }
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
  const croppingId = useCanvasStore((state) => state.croppingId);
  const setCroppingId = useCanvasStore((state) => state.setCroppingId);
  const setSaveComponentOpen = useCanvasStore((state) => state.setSaveComponentOpen);
  const isGuest = useCanvasStore((state) => state.isGuest);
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
  const connectors = selected.filter(
    (element): element is ConnectorElement => element.type === "connector",
  );
  const singleImage =
    selected.length === 1 && representative.type === "image"
      ? (representative as ImageElement)
      : null;
  const singleFrame =
    selected.length === 1 && representative.type === "frame"
      ? (representative as FrameElement)
      : null;
  const hasGroup = selected.some((element) => Boolean(element.groupId));
  const allLocked = selected.every((element) => element.locked === true);
  const frameableSelection = selected.filter(
    (element) => element.type !== "frame" && !element.locked && !element.hidden,
  );
  const apply = (patch: Partial<ElementStyle>) => applyStyleToSelection(runtime, patch);

  const resetCrop = () => {
    if (!singleImage) return;
    runtime.history.stopCapturing();
    patchElement(runtime.doc, singleImage.id, resetImageCrop(singleImage));
    runtime.history.stopCapturing();
    useCanvasStore.getState().bumpElementsVersion();
    runtime.notifyLocalEdit();
  };

  const applyConnectorPatch = (patch: ElementPatch) => {
    runtime.history.stopCapturing();
    for (const connector of connectors) {
      patchElement(runtime.doc, connector.id, patch);
    }
    runtime.history.stopCapturing();
    runtime.notifyLocalEdit();
  };
  const connectorRouting: ConnectorRouting = connectors[0]?.routing ?? "straight";
  const startMarker: ConnectorMarker = connectors[0]
    ? getConnectorMarker(connectors[0], "start")
    : "none";
  const endMarker: ConnectorMarker = connectors[0]
    ? getConnectorMarker(connectors[0], "end")
    : "none";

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
        <>
          <ColorMenu
            label="Text"
            value={style.textColor}
            colors={TEXT_PALETTE}
            onSelect={(textColor) => apply({ textColor })}
            testId="style-text-color"
          />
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
          <SimpleTooltip label="Bold">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Bold"
              aria-pressed={style.fontWeight === "bold"}
              data-testid="style-bold"
              className={cn(
                "text-muted-foreground",
                style.fontWeight === "bold" && "bg-primary-soft text-primary-soft-foreground",
              )}
              onClick={() => apply({ fontWeight: style.fontWeight === "bold" ? "normal" : "bold" })}
            >
              <Bold />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Italic">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Italic"
              aria-pressed={style.fontStyle === "italic"}
              data-testid="style-italic"
              className={cn(
                "text-muted-foreground",
                style.fontStyle === "italic" && "bg-primary-soft text-primary-soft-foreground",
              )}
              onClick={() =>
                apply({ fontStyle: style.fontStyle === "italic" ? "normal" : "italic" })
              }
            >
              <Italic />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Underline">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Underline"
              aria-pressed={style.textDecoration === "underline"}
              data-testid="style-underline"
              className={cn(
                "text-muted-foreground",
                style.textDecoration === "underline" &&
                  "bg-primary-soft text-primary-soft-foreground",
              )}
              onClick={() =>
                apply({
                  textDecoration:
                    style.textDecoration === "underline" ? "none" : "underline",
                })
              }
            >
              <Underline />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Align left">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align text left"
              aria-pressed={style.textAlign === "left"}
              className={cn(
                "text-muted-foreground",
                style.textAlign === "left" && "bg-primary-soft text-primary-soft-foreground",
              )}
              onClick={() => apply({ textAlign: "left" })}
            >
              <AlignLeft />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Align centre">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align text centre"
              aria-pressed={style.textAlign === "center"}
              className={cn(
                "text-muted-foreground",
                style.textAlign === "center" && "bg-primary-soft text-primary-soft-foreground",
              )}
              onClick={() => apply({ textAlign: "center" })}
            >
              <AlignCenter />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Align right">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align text right"
              aria-pressed={style.textAlign === "right"}
              className={cn(
                "text-muted-foreground",
                style.textAlign === "right" && "bg-primary-soft text-primary-soft-foreground",
              )}
              onClick={() => apply({ textAlign: "right" })}
            >
              <AlignRight />
            </Button>
          </SimpleTooltip>
        </>
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 px-2 text-xs font-medium text-muted-foreground"
            aria-label="Opacity"
            data-testid="style-opacity"
          >
            <span
              aria-hidden="true"
              className="inline-block size-3.5 rounded-[4px] border border-current"
              style={{ opacity: style.opacity }}
            />
            <span className="hidden lg:inline">{Math.round(style.opacity * 100)}%</span>
            <ChevronDown className="size-3 text-subtle-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Opacity</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={String(style.opacity)}
            onValueChange={(value) => apply({ opacity: Number(value) })}
          >
            {OPACITY_OPTIONS.map((opacity) => (
              <DropdownMenuRadioItem key={opacity} value={String(opacity)}>
                {Math.round(opacity * 100)}%
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {!isGuest ? (
        <SimpleTooltip label="Save selection to shape library">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Save selection to shape library"
            data-testid="save-component"
            className="text-muted-foreground"
            onClick={() => setSaveComponentOpen(true)}
          >
            <PackagePlus />
          </Button>
        </SimpleTooltip>
      ) : null}
      {selected.length >= 2 ? (
        <SimpleTooltip label="Group (Ctrl/⌘ G)">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Group selection"
            data-testid="group-selection"
            className="text-muted-foreground"
            onClick={() => groupSelection(runtime)}
          >
            <Group />
          </Button>
        </SimpleTooltip>
      ) : null}
      {hasGroup ? (
        <SimpleTooltip label="Ungroup (Ctrl/⌘ Shift G)">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Ungroup selection"
            data-testid="ungroup-selection"
            className="text-muted-foreground"
            onClick={() => ungroupSelection(runtime)}
          >
            <Ungroup />
          </Button>
        </SimpleTooltip>
      ) : null}
      <SimpleTooltip label={allLocked ? "Unlock selection" : "Lock selection"}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={allLocked ? "Unlock selection" : "Lock selection"}
          aria-pressed={allLocked}
          data-testid="lock-selection"
          className={cn(
            "text-muted-foreground",
            allLocked && "bg-primary-soft text-primary-soft-foreground",
          )}
          onClick={() => setSelectionLocked(runtime, !allLocked)}
        >
          {allLocked ? <LockOpen /> : <Lock />}
        </Button>
      </SimpleTooltip>
      {singleFrame ? (
        <>
          <FrameNameInput
            key={singleFrame.id}
            initialName={singleFrame.name ?? "Frame"}
            onCommit={(name) => {
              runtime.history.stopCapturing();
              patchElement(runtime.doc, singleFrame.id, { name });
              runtime.history.stopCapturing();
              runtime.notifyLocalEdit();
            }}
          />
          <SimpleTooltip label="Select everything in frame">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Select frame contents"
              data-testid="select-frame-contents"
              className="text-muted-foreground"
              onClick={() => selectFrameContents(runtime, singleFrame.id)}
            >
              <BoxSelect />
            </Button>
          </SimpleTooltip>
        </>
      ) : null}
      {frameableSelection.length > 0 ? (
        <SimpleTooltip label="Frame selection">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Frame selection"
            data-testid="create-frame-selection"
            className="text-muted-foreground"
            onClick={() => createFrameFromSelection(runtime)}
          >
            <Frame />
          </Button>
        </SimpleTooltip>
      ) : null}

      {singleImage ? (
        <>
          <SimpleTooltip label={croppingId === singleImage.id ? "Finish cropping" : "Crop image"}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Crop image"
              aria-pressed={croppingId === singleImage.id}
              data-testid="image-crop"
              className={cn(
                "text-muted-foreground",
                croppingId === singleImage.id && "bg-primary-soft text-primary-soft-foreground",
              )}
              onClick={() =>
                setCroppingId(croppingId === singleImage.id ? null : singleImage.id)
              }
            >
              <Crop />
            </Button>
          </SimpleTooltip>
          {isImageCropped(singleImage) ? (
            <SimpleTooltip label="Reset crop">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Reset image crop"
                data-testid="image-crop-reset"
                className="text-muted-foreground"
                onClick={resetCrop}
              >
                <RotateCcw />
              </Button>
            </SimpleTooltip>
          ) : null}
        </>
      ) : null}

      {connectors.length > 0 ? (
        <>
          {(["start", "end"] as const).map((side) => {
            const marker = side === "start" ? startMarker : endMarker;
            const label = CONNECTOR_MARKERS.find((option) => option.value === marker)?.label ?? marker;
            return (
              <DropdownMenu key={side}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "gap-1 px-2 text-xs font-medium text-muted-foreground",
                      marker !== "none" && "bg-primary-soft text-primary-soft-foreground",
                    )}
                    aria-label={side === "start" ? "Start marker" : "End marker"}
                    data-testid={side === "start" ? "style-start-marker" : "style-end-marker"}
                  >
                    <span className="hidden xl:inline">{side === "start" ? "Start" : "End"}</span>
                    <span>{label}</span>
                    <ChevronDown className="size-3 text-subtle-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuLabel>{side === "start" ? "Start marker" : "End marker"}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={marker}
                    onValueChange={(value) =>
                      applyConnectorPatch(
                        side === "start"
                          ? { startMarker: value as ConnectorMarker, startArrow: value !== "none" }
                          : { endMarker: value as ConnectorMarker, endArrow: value !== "none" },
                      )
                    }
                  >
                    {CONNECTOR_MARKERS.map((option) => (
                      <DropdownMenuRadioItem key={option.value} value={option.value}>
                        {option.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            );
          })}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 px-2 text-xs font-medium capitalize text-muted-foreground"
                aria-label="Connector routing"
                data-testid="style-connector-routing"
              >
                <span className="hidden lg:inline">{connectorRouting}</span>
                <ChevronDown className="size-3 text-subtle-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Connector routing</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={connectorRouting}
                onValueChange={(value) =>
                  applyConnectorPatch({ routing: value as ConnectorRouting })
                }
              >
                <DropdownMenuRadioItem value="straight" className="capitalize">
                  Straight
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="elbow" className="capitalize">
                  Elbow
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="curved" className="capitalize">
                  Curved
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <ConnectorLabelInput
            key={connectors.map((connector) => connector.id).join(",")}
            initialLabel={connectors[0]?.label ?? ""}
            onCommit={(label) => applyConnectorPatch({ label })}
          />
        </>
      ) : null}

      {selected.length >= 2 ? (
        <>
          <div className="mx-0.5 h-6 w-px bg-border" aria-hidden="true" />
          <SimpleTooltip label="Align left">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align left"
              className="text-muted-foreground"
              onClick={() => alignSelection(runtime, "left")}
            >
              <AlignStartVertical />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Align horizontal centres">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align horizontal centres"
              className="text-muted-foreground"
              onClick={() => alignSelection(runtime, "center-x")}
            >
              <AlignCenterVertical />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Align right">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align right"
              className="text-muted-foreground"
              onClick={() => alignSelection(runtime, "right")}
            >
              <AlignEndVertical />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Align top">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align top"
              className="text-muted-foreground"
              onClick={() => alignSelection(runtime, "top")}
            >
              <AlignStartHorizontal />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Align vertical centres">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align vertical centres"
              className="text-muted-foreground"
              onClick={() => alignSelection(runtime, "middle-y")}
            >
              <AlignCenterHorizontal />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip label="Align bottom">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Align bottom"
              className="text-muted-foreground"
              onClick={() => alignSelection(runtime, "bottom")}
            >
              <AlignEndHorizontal />
            </Button>
          </SimpleTooltip>
          {selected.length >= 3 ? (
            <>
              <SimpleTooltip label="Distribute horizontally">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Distribute horizontally"
                  className="text-muted-foreground"
                  onClick={() => distributeSelection(runtime, "horizontal")}
                >
                  <AlignHorizontalJustifyCenter />
                </Button>
              </SimpleTooltip>
              <SimpleTooltip label="Distribute vertically">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Distribute vertically"
                  className="text-muted-foreground"
                  onClick={() => distributeSelection(runtime, "vertical")}
                >
                  <AlignVerticalJustifyCenter />
                </Button>
              </SimpleTooltip>
            </>
          ) : null}
        </>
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

function FrameNameInput({
  initialName,
  onCommit,
}: {
  initialName: string;
  onCommit: (name: string) => void;
}) {
  const [value, setValue] = React.useState(initialName);
  const commit = () => {
    const next = value.trim().slice(0, 120) || "Frame";
    if (next !== initialName) onCommit(next);
  };
  return (
    <input
      value={value}
      maxLength={120}
      placeholder="Frame name…"
      aria-label="Frame name"
      data-testid="frame-name-input"
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          setValue(initialName);
          event.currentTarget.blur();
        }
      }}
      className="h-7 w-28 rounded-md border border-input bg-card px-2 text-xs text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
    />
  );
}

function ConnectorLabelInput({
  initialLabel,
  onCommit,
}: {
  initialLabel: string;
  onCommit: (label: string) => void;
}) {
  const [value, setValue] = React.useState(initialLabel);
  const commit = () => {
    const next = value.trim().slice(0, 500);
    if (next !== initialLabel) onCommit(next);
  };
  return (
    <input
      value={value}
      maxLength={500}
      placeholder="Label…"
      aria-label="Connector label"
      data-testid="style-connector-label"
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          setValue(initialLabel);
          event.currentTarget.blur();
        }
      }}
      className="h-7 w-24 rounded-md border border-input bg-card px-2 text-xs text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
    />
  );
}
