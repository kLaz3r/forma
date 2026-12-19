"use client";

import * as React from "react";
import type * as Y from "yjs";
import {
  getElementBounds,
  getElementsMap,
  isYMap,
  materializeElements,
  readElementFromYMap,
  SpatialIndex,
  type CanvasElement,
  type ElementLookup,
} from "@forma/canvas-core";

const elementVersions = new WeakMap<object, number>();

/**
 * Subscribes to a single element's Y.Map. Only the component rendered for
 * that element re-renders when its fields change.
 */
export function useElement(id: string, ymap: Y.Map<unknown>): CanvasElement | null {
  const subscribe = React.useCallback(
    (onStoreChange: () => void) => {
      const handler = () => {
        elementVersions.set(ymap, (elementVersions.get(ymap) ?? 0) + 1);
        onStoreChange();
      };
      ymap.observeDeep(handler);
      return () => ymap.unobserveDeep(handler);
    },
    [ymap],
  );
  const getSnapshot = React.useCallback(() => elementVersions.get(ymap) ?? 0, [ymap]);
  const version = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return React.useMemo(() => {
    void version;
    return readElementFromYMap(id, ymap);
  }, [id, ymap, version]);
}

/**
 * Materialises all elements and re-renders only when something in the
 * elements map changes (used by toolbars that need the selected elements).
 */
export function useDocElements(doc: Y.Doc): CanvasElement[] {
  const elementsMap = getElementsMap(doc);
  const versionRef = React.useRef<{ map: object; version: number }>({ map: elementsMap, version: 0 });
  const subscribe = React.useCallback(
    (onStoreChange: () => void) => {
      const handler = () => {
        versionRef.current = { map: elementsMap, version: versionRef.current.version + 1 };
        onStoreChange();
      };
      elementsMap.observeDeep(handler);
      return () => elementsMap.unobserveDeep(handler);
    },
    [elementsMap],
  );
  const getSnapshot = React.useCallback(
    () => (versionRef.current.map === elementsMap ? versionRef.current.version : 0),
    [elementsMap],
  );
  const version = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return React.useMemo(() => {
    void version;
    return materializeElements(doc);
  }, [doc, version]);
}

/**
 * Throttled variant of `useDocElements` used by secondary views (minimap).
 * Subscribes to the document but only re-materialises elements at most once
 * per `intervalMs`, so rapid collaborative edits do not pay the full
 * materialisation cost on every change.
 */
export function useThrottledDocElements(doc: Y.Doc, intervalMs = 200): CanvasElement[] {
  const elementsMap = getElementsMap(doc);
  const [elements, setElements] = React.useState<CanvasElement[]>(() =>
    materializeElements(doc),
  );
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    const refresh = () => setElements(materializeElements(doc));
    refresh();
    const handler = () => {
      if (timerRef.current) return;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        refresh();
      }, intervalMs);
    };
    elementsMap.observeDeep(handler);
    return () => {
      elementsMap.unobserveDeep(handler);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [doc, elementsMap, intervalMs]);

  return elements;
}

export interface ElementsIndex {
  ids: string[];
  revision: number;
  lookup: ElementLookup;
  spatialIndex: SpatialIndex;
}

export interface DocSpatialIndex {
  index: SpatialIndex;
  lookup: ElementLookup;
}

/**
 * Maintains the ordered element id list, id -> element lookup cache and an
 * incrementally updated R-tree spatial index. Deep changes update only the
 * affected cache entries and index bounds; the spatial ref is published
 * synchronously before React re-renders so culling and selection see fresh
 * bounds. Passing an external ref lets the parent canvas share this index.
 */
export function useElementsIndex(
  doc: Y.Doc,
  spatialRef?: React.RefObject<DocSpatialIndex>,
): ElementsIndex {
  const elementsMap = getElementsMap(doc);
  const cacheRef = React.useRef(new Map<string, CanvasElement>());
  const fallbackSpatialRef = React.useRef<DocSpatialIndex>({
    index: new SpatialIndex(),
    lookup: () => null,
  });
  const targetSpatialRef = spatialRef ?? fallbackSpatialRef;
  const [state, setState] = React.useState<{ ids: string[]; revision: number }>({
    ids: [],
    revision: 0,
  });

  React.useEffect(() => {
    const cache = cacheRef.current;
    const index = new SpatialIndex();
    const lookup: ElementLookup = (id) => cache.get(id) ?? null;
    targetSpatialRef.current = { index, lookup };

    const readKey = (key: string) => {
      const ymap = elementsMap.get(key);
      if (!isYMap(ymap)) {
        cache.delete(key);
        return;
      }
      const element = readElementFromYMap(key, ymap);
      if (element) cache.set(key, element);
      else cache.delete(key);
    };
    const sortedIds = () =>
      [...cache.values()]
        .sort((a, b) => (a.z < b.z ? -1 : a.z > b.z ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((element) => element.id);

    const refreshAll = () => {
      cache.clear();
      index.clear();
      elementsMap.forEach((value, key) => {
        if (!isYMap(value)) return;
        const element = readElementFromYMap(key, value);
        if (element) cache.set(key, element);
      });
      for (const element of cache.values()) {
        index.insert(element.id, getElementBounds(element, lookup));
      }
      targetSpatialRef.current = { index, lookup };
      setState((prev) => {
        const ids = sortedIds();
        if (prev.ids.length === ids.length && prev.ids.every((id, index) => id === ids[index])) {
          return { ids: prev.ids, revision: prev.revision + 1 };
        }
        return { ids, revision: prev.revision + 1 };
      });
    };

    refreshAll();
    const handler = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
      const changedKeys = new Set<string>();
      for (const event of events) {
        if (event.target === elementsMap) {
          const keysChanged = (event as unknown as { keysChanged?: Set<string> }).keysChanged;
          if (keysChanged) keysChanged.forEach((key) => changedKeys.add(key));
        } else {
          const rootKey = event.path[0];
          if (typeof rootKey === "string") changedKeys.add(rootKey);
        }
      }
      for (const key of changedKeys) readKey(key);
      for (const key of changedKeys) {
        const element = cache.get(key);
        if (element) index.update(key, getElementBounds(element, lookup));
        else index.remove(key);
      }
      // Connector bounds depend on their attached target elements.
      for (const element of cache.values()) {
        if (element.type === "connector") {
          index.update(element.id, getElementBounds(element, lookup));
        }
      }
      targetSpatialRef.current = { index, lookup };
      setState((prev) => {
        const ids = sortedIds();
        if (prev.ids.length === ids.length && prev.ids.every((id, index) => id === ids[index])) {
          return { ids: prev.ids, revision: prev.revision + 1 };
        }
        return { ids, revision: prev.revision + 1 };
      });
    };
    elementsMap.observeDeep(handler);
    return () => elementsMap.unobserveDeep(handler);
  }, [doc, elementsMap, targetSpatialRef]);

  const lookup = React.useCallback<ElementLookup>((id) => cacheRef.current.get(id) ?? null, []);
  return {
    ids: state.ids,
    revision: state.revision,
    lookup,
    spatialIndex: targetSpatialRef.current.index,
  };
}

/** Font family used for canvas text (matches the page's computed body font). */
let cachedFontFamily: string | null = null;
export const CANVAS_FONT_FALLBACK =
  "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export function getCanvasFontFamily(): string {
  if (cachedFontFamily) return cachedFontFamily;
  if (typeof window === "undefined") return CANVAS_FONT_FALLBACK;
  const computed = window.getComputedStyle(document.body).fontFamily;
  cachedFontFamily = computed && computed.length > 0 ? computed : CANVAS_FONT_FALLBACK;
  return cachedFontFamily;
}
