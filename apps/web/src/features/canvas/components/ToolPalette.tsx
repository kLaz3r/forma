"use client";

import * as React from "react";
import {
  ArrowUpRight,
  Circle,
  Diamond,
  Frame,
  Hand,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  MousePointer2,
  PenLine,
  Square,
  StickyNote,
  Type,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { addImageFilesToBoard } from "../lib/add-image";
import { useOptionalBoardRuntime } from "../runtime";
import { useCanvasStore, type Tool } from "../store";

interface ToolDefinition {
  id: Tool;
  icon: LucideIcon;
  label: string;
  shortcut: string;
  requiresEdit: boolean;
  groupEnd?: boolean;
}

const TOOLS: ToolDefinition[] = [
  { id: "select", icon: MousePointer2, label: "Select", shortcut: "V", requiresEdit: false, groupEnd: true },
  { id: "hand", icon: Hand, label: "Pan", shortcut: "H", requiresEdit: false, groupEnd: true },
  { id: "rectangle", icon: Square, label: "Rectangle", shortcut: "R", requiresEdit: true },
  { id: "ellipse", icon: Circle, label: "Ellipse", shortcut: "O", requiresEdit: true },
  { id: "diamond", icon: Diamond, label: "Diamond", shortcut: "D", requiresEdit: true },
  { id: "sticky", icon: StickyNote, label: "Sticky note", shortcut: "S", requiresEdit: true },
  { id: "text", icon: Type, label: "Text", shortcut: "T", requiresEdit: true },
  { id: "frame", icon: Frame, label: "Frame", shortcut: "F", requiresEdit: true, groupEnd: true },
  { id: "connector", icon: ArrowUpRight, label: "Connector", shortcut: "C", requiresEdit: true },
  { id: "pen", icon: PenLine, label: "Freehand", shortcut: "P", requiresEdit: true },
  { id: "comment", icon: MessageSquarePlus, label: "Comment", shortcut: "M", requiresEdit: false },
];

export function ToolPalette() {
  const runtime = useOptionalBoardRuntime();
  const activeTool = useCanvasStore((state) => state.tool);
  const canEdit = useCanvasStore((state) => state.canEdit);
  const setTool = useCanvasStore((state) => state.setTool);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);

  const visible = TOOLS.filter((tool) => canEdit || !tool.requiresEdit);

  async function handleFiles(files: File[]) {
    if (uploading || !runtime) return;
    const images = files.filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) return;
    setUploading(true);
    try {
      const ids = await addImageFilesToBoard(runtime, images, null);
      if (ids.length > 0) {
        toast.success(`Added ${ids.length} image${ids.length === 1 ? "" : "s"}`);
      }
    } catch (error) {
      toast.error(errorMessage(error, "Could not upload that image."));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      role="toolbar"
      aria-label="Canvas tools"
      data-testid="tool-palette"
      className="absolute left-3 top-1/2 z-toolbar flex -translate-y-1/2 flex-col gap-0.5 rounded-xl border border-border bg-card/95 p-1.5 shadow-md backdrop-blur sm:left-4"
    >
      {visible.map((tool) => {
        const active = activeTool === tool.id;
        return (
          <div key={tool.id}>
            <SimpleTooltip label={`${tool.label} · ${tool.shortcut}`} side="right">
              <button
                type="button"
                aria-label={`${tool.label} tool`}
                aria-pressed={active}
                data-testid={`tool-${tool.id}`}
                onClick={() => setTool(tool.id)}
                className={cn(
                  "flex size-9 items-center justify-center rounded-lg transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                <tool.icon className="size-[18px]" />
              </button>
            </SimpleTooltip>
            {tool.groupEnd && tool.id !== "text" && canEdit ? (
              <div className="mx-auto my-1 h-px w-5 bg-border" aria-hidden="true" />
            ) : null}
          </div>
        );
      })}
      {canEdit ? (
        <>
          <div className="mx-auto my-1 h-px w-5 bg-border" aria-hidden="true" />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            multiple
            className="hidden"
            data-testid="image-file-input"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void handleFiles(files);
            }}
          />
          <SimpleTooltip label="Add image" side="right">
            <button
              type="button"
              aria-label="Add image"
              disabled={uploading}
              data-testid="tool-image"
              onClick={() => fileInputRef.current?.click()}
              className="flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="size-[18px] animate-spin" />
              ) : (
                <ImagePlus className="size-[18px]" />
              )}
            </button>
          </SimpleTooltip>
        </>
      ) : null}
    </div>
  );
}
