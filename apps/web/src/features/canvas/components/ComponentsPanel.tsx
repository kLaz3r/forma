"use client";

import * as React from "react";
import { Loader2, Pencil, RefreshCw, Shapes, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { serializeSvg } from "@forma/canvas-core";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { insertComponent } from "../actions";
import {
  COMPONENT_DRAG_TYPE,
  COMPONENTS_CHANGED_EVENT,
  deleteComponent,
  fetchComponents,
  updateComponent,
  type CanvasComponent,
} from "../lib/component-library";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

function previewUrl(component: CanvasComponent): string | null {
  try {
    const svg = serializeSvg(component.elements, {
      padding: 8,
      background: "transparent",
    });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    return null;
  }
}

export function ComponentsPanel() {
  const runtime = useBoardRuntime();
  const canEdit = useCanvasStore((state) => state.canEdit);
  const [open, setOpen] = React.useState(false);
  const [components, setComponents] = React.useState<CanvasComponent[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchComponents();
      setComponents(next);
      setError(null);
    } catch (loadError) {
      setError(errorMessage(loadError, "Could not load your shape library."));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    const onChange = () => void load();
    window.addEventListener(COMPONENTS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(COMPONENTS_CHANGED_EVENT, onChange);
  }, [load]);

  const filtered = React.useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return components;
    return components.filter((component) =>
      `${component.name} ${component.description ?? ""}`.toLowerCase().includes(term),
    );
  }, [components, query]);

  const insert = (component: CanvasComponent) => {
    if (!canEdit) {
      toast.error("You need edit access to add components.");
      return;
    }
    const ids = insertComponent(runtime, component, null);
    if (ids.length > 0) toast.success(`Added ${component.name}`);
  };

  const startRename = (component: CanvasComponent) => {
    setDraft(component.name);
    setRenamingId(component.id);
  };

  const commitRename = async (component: CanvasComponent) => {
    if (renamingId !== component.id) return;
    const name = draft.trim().slice(0, 80);
    setRenamingId(null);
    if (!name || name === component.name) return;
    try {
      const updated = await updateComponent(component.id, { name });
      setComponents((current) =>
        current.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
    } catch (renameError) {
      toast.error(errorMessage(renameError, "Could not rename that component."));
    }
  };

  const remove = async (component: CanvasComponent) => {
    try {
      await deleteComponent(component.id);
      setComponents((current) => current.filter((entry) => entry.id !== component.id));
      toast.success(`Deleted ${component.name}`);
    } catch (removeError) {
      toast.error(errorMessage(removeError, "Could not delete that component."));
    }
  };

  return (
    <div className="relative">
      <Button
        variant={open ? "default" : "outline"}
        size="sm"
        aria-expanded={open}
        aria-controls="components-panel"
        data-testid="components-button"
        onClick={() => setOpen((value) => !value)}
      >
        <Shapes />
        <span className="hidden md:inline">Components</span>
      </Button>
      {open ? (
        <div
          id="components-panel"
          data-testid="components-panel"
          className="forma-rise absolute right-0 top-10 w-80 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Shapes className="size-3.5" /> Shape library
            </span>
            <span className="flex items-center gap-1.5">
              <span className="tabular-nums">{components.length}</span>
              <button
                type="button"
                aria-label="Refresh components"
                title="Refresh"
                className="flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                onClick={() => void load()}
              >
                <RefreshCw className={cn("size-3", loading && "animate-spin")} />
              </button>
            </span>
          </div>
          <div className="border-b border-border p-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search components…"
              aria-label="Search components"
              data-testid="component-search-input"
              className="h-8 w-full rounded-md border border-input bg-card px-2.5 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
            />
          </div>
          {error ? (
            <div className="px-3 py-4 text-sm text-muted-foreground">
              <p>{error}</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          ) : loading && components.length === 0 ? (
            <div className="flex items-center gap-2 px-3 py-5 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading library…
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">
              {components.length === 0
                ? "No saved components yet. Select objects on the canvas and choose Save to library."
                : "No components match that search."}
            </p>
          ) : (
            <ul className="scrollbar-thin max-h-[min(60vh,28rem)] space-y-1.5 overflow-y-auto p-2">
              {filtered.map((component) => {
                const preview = previewUrl(component);
                return (
                  <li
                    key={component.id}
                    draggable={canEdit && renamingId !== component.id}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(COMPONENT_DRAG_TYPE, component.id);
                      event.dataTransfer.effectAllowed = "copy";
                    }}
                    data-testid="component-item"
                    className="flex items-start gap-1.5 rounded-lg border border-border bg-card p-1.5 transition-colors hover:bg-surface-muted/50"
                  >
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => insert(component)}
                      aria-label={`Insert ${component.name}`}
                      data-testid="component-insert"
                      title={canEdit ? "Click to insert or drag onto the canvas" : "View only"}
                      className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white p-1 transition-colors hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {preview ? (
                        <img
                          src={preview}
                          alt=""
                          width={80}
                          height={56}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <Shapes className="size-4 text-muted-foreground" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1 py-0.5">
                      {renamingId === component.id ? (
                        <input
                          autoFocus
                          value={draft}
                          maxLength={80}
                          aria-label="Component name"
                          data-testid="component-name-edit"
                          onChange={(event) => setDraft(event.target.value)}
                          onBlur={() => void commitRename(component)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void commitRename(component);
                            } else if (event.key === "Escape") {
                              event.preventDefault();
                              setRenamingId(null);
                            }
                          }}
                          className="h-7 w-full rounded-md border border-ring bg-card px-2 text-sm text-foreground shadow-xs outline-none ring-2 ring-ring/20"
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => insert(component)}
                          className="block w-full truncate text-left text-sm font-medium text-foreground hover:text-primary disabled:cursor-not-allowed"
                        >
                          {component.name}
                        </button>
                      )}
                      {component.description ? (
                        <p className="truncate text-xs text-muted-foreground" title={component.description}>
                          {component.description}
                        </p>
                      ) : null}
                      <p className="text-[11px] text-muted-foreground">
                        {component.elementCount} object{component.elementCount === 1 ? "" : "s"} ·{" "}
                        {Math.round(component.width)}×{Math.round(component.height)}
                      </p>
                    </div>
                    {canEdit ? (
                      <div className="flex shrink-0 flex-col gap-0.5">
                        <button
                          type="button"
                          aria-label={`Rename ${component.name}`}
                          title="Rename"
                          className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
                          onClick={() => startRename(component)}
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${component.name}`}
                          title="Delete"
                          data-testid="component-delete"
                          className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive-soft hover:text-destructive"
                          onClick={() => void remove(component)}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
