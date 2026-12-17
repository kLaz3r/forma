"use client";

import * as React from "react";
import type * as Y from "yjs";
import {
  compareByZ,
  elementIntersectsCullRect,
  getElementsMap,
  isYMap,
  viewportCullRect,
  type CanvasThemeName,
} from "@forma/canvas-core";
import { useElementsIndex, type DocSpatialIndex } from "../hooks/use-elements";
import { useCanvasStore } from "../store";
import {
  ConnectorNode,
  ElementNode,
  type ElementPointerHandler,
  type RegisterNode,
} from "./ElementNode";

export interface ElementsLayerProps {
  doc: Y.Doc;
  registerNode: RegisterNode;
  onPointerDown: ElementPointerHandler;
  onDoubleClick: ElementPointerHandler;
  theme: CanvasThemeName;
  sketch: boolean;
  spatialIndexRef?: React.RefObject<DocSpatialIndex>;
}

/**
 * Renders the ordered element list. Memoised so draft/selection overlays never
 * re-render individual elements; each ElementNode/ConnectorNode then only
 * re-renders for its own changes.
 */
export const ElementsLayer = React.memo(function ElementsLayer({
  doc,
  registerNode,
  onPointerDown,
  onDoubleClick,
  theme,
  sketch,
  spatialIndexRef,
}: ElementsLayerProps) {
  const { ids, revision, lookup } = useElementsIndex(doc, spatialIndexRef);
  const elementsMap = getElementsMap(doc);
  const viewport = useCanvasStore((state) => state.viewport);
  const stageSize = useCanvasStore((state) => state.stageSize);
  const selection = useCanvasStore((state) => state.selection);
  const editingId = useCanvasStore((state) => state.editingId);
  const croppingId = useCanvasStore((state) => state.croppingId);

  // Keep selection / text editing consistent with remotely deleted elements.
  React.useEffect(() => {
    const state = useCanvasStore.getState();
    const existing = new Set(ids);
    if (state.editingId && !existing.has(state.editingId)) {
      state.setEditingId(null);
    }
    let stale = false;
    for (const id of state.selection) {
      if (!existing.has(id)) {
        stale = true;
        break;
      }
    }
    if (stale) {
      state.setSelection([...state.selection].filter((id) => existing.has(id)));
    }
    state.bumpElementsVersion();
  }, [ids]);

  const renderIds = React.useMemo(() => {
    void revision;
    const cullRect = viewportCullRect(viewport, stageSize);
    const frames: string[] = [];
    const rest: string[] = [];
    const added = new Set<string>();
    const add = (id: string) => {
      if (added.has(id)) return;
      const element = lookup(id);
      if (!element) return;
      added.add(id);
      if (element.type === "frame") frames.push(id);
      else rest.push(id);
    };
    for (const id of selection) add(id);
    if (editingId) add(editingId);
    if (croppingId) add(croppingId);

    const spatial = spatialIndexRef?.current;
    if (spatial && spatial.index.size > 0) {
      for (const id of spatial.index.search(cullRect)) {
        const element = lookup(id);
        if (!element || element.hidden) continue;
        add(id);
      }
    } else {
      for (const id of ids) {
        const element = lookup(id);
        if (!element) continue;
        if (element.hidden) continue;
        if (!elementIntersectsCullRect(element, cullRect, lookup)) continue;
        add(id);
      }
    }

    const compare = (a: string, b: string) => {
      const elementA = lookup(a);
      const elementB = lookup(b);
      if (!elementA || !elementB) return 0;
      return compareByZ(elementA, elementB);
    };
    frames.sort(compare);
    rest.sort(compare);
    return [...frames, ...rest];
  }, [
    ids,
    lookup,
    revision,
    viewport,
    stageSize,
    selection,
    editingId,
    croppingId,
    spatialIndexRef,
  ]);

  return (
    <>
      {renderIds.map((id) => {
        const ymap = elementsMap.get(id);
        if (!isYMap(ymap)) return null;
        const element = lookup(id);
        if (element?.type === "connector") {
          return (
            <ConnectorNode
              key={id}
              id={id}
              ymap={ymap}
              lookup={lookup}
              revision={revision}
              registerNode={registerNode}
              onPointerDown={onPointerDown}
              onDoubleClick={onDoubleClick}
              theme={theme}
              sketch={sketch}
            />
          );
        }
        return (
          <ElementNode
            key={id}
            id={id}
            ymap={ymap}
            lookup={lookup}
            registerNode={registerNode}
            onPointerDown={onPointerDown}
            onDoubleClick={onDoubleClick}
            theme={theme}
            sketch={sketch}
          />
        );
      })}
    </>
  );
});
