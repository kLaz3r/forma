"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import { getElementCenter } from "@forma/canvas-core";
import { useDocElements } from "../hooks/use-elements";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

function searchableText(element: { name?: string; type: string; text?: string }): string {
  const parts: string[] = [];
  if (element.name) parts.push(element.name);
  if (element.text) parts.push(element.text);
  return parts.join(" ").toLowerCase();
}

/**
 * Quick board search (Ctrl/⌘+F). Finds text, stickies and named layers and
 * jumps the viewport to the selected result.
 */
export function BoardSearch() {
  const runtime = useBoardRuntime();
  const open = useCanvasStore((state) => state.searchOpen);
  const setOpen = useCanvasStore((state) => state.setSearchOpen);
  const elements = useDocElements(runtime.doc);
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => clearTimeout(timer);
  }, [open]);

  if (!open) return null;

  const term = query.trim().toLowerCase();
  const results =
    term.length === 0
      ? []
      : elements
          .filter((element) => !element.hidden && element.type !== "freehand")
          .filter((element) => searchableText(element).includes(term))
          .slice(0, 12);

  const jumpTo = (id: string) => {
    const element = elements.find((candidate) => candidate.id === id);
    if (!element) return;
    const state = useCanvasStore.getState();
    if (!element.locked && !element.hidden) state.setSelection([element.id]);
    const center = getElementCenter(element);
    state.setViewport({
      ...state.viewport,
      x: state.stageSize.width / 2 - center.x * state.viewport.scale,
      y: state.stageSize.height / 2 - center.y * state.viewport.scale,
    });
    state.setSearchOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Search board"
      data-testid="board-search"
      className="forma-rise absolute left-1/2 top-16 z-panel w-[min(22rem,calc(100%-1.5rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        } else if (event.key === "Enter" && results[0]) {
          event.preventDefault();
          jumpTo(results[0].id);
        }
      }}
    >
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find text on this board…"
          aria-label="Search text"
          data-testid="board-search-input"
          className="h-10 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          aria-label="Close search"
          className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
          onClick={() => setOpen(false)}
        >
          <X className="size-4" />
        </button>
      </div>
      {term.length > 0 ? (
        results.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">No matching elements.</p>
        ) : (
          <ul className="scrollbar-thin max-h-64 overflow-y-auto p-1" data-testid="board-search-results">
            {results.map((element) => {
              const label =
                element.name?.trim() ||
                (element.type === "text" || element.type === "sticky"
                  ? element.text.trim().replace(/\s+/g, " ").slice(0, 60) || "Empty text"
                  : element.type);
              return (
                <li key={element.id}>
                  <button
                    type="button"
                    onClick={() => jumpTo(element.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
                  >
                    <span className="truncate">{label}</span>
                    <span className="shrink-0 text-[11px] capitalize text-muted-foreground">
                      {element.type}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <p className="px-3 py-2.5 text-xs text-muted-foreground">
          Search text in text blocks, sticky notes and named layers. Press Enter to jump to the first
          match.
        </p>
      )}
    </div>
  );
}
