"use client";

import * as React from "react";
import type * as Y from "yjs";
import { getElementsMap, isYMap } from "@forma/canvas-core";
import { useElementsIndex } from "../hooks/use-elements";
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
}: ElementsLayerProps) {
  const { ids, revision, lookup } = useElementsIndex(doc);
  const elementsMap = getElementsMap(doc);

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

  return (
    <>
      {ids.map((id) => {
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
          />
        );
      })}
    </>
  );
});
