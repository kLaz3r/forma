"use client";

import * as React from "react";
import type * as Y from "yjs";
import {
  getElementsMap,
  isYMap,
  materializeElements,
  readElementFromYMap,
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
      ymap.observe(handler);
      return () => ymap.unobserve(handler);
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

export interface ElementsIndex {
  ids: string[];
  revision: number;
  lookup: ElementLookup;
}

/**
 * Maintains the ordered element id list and an id -> element lookup cache.
 * Deep changes update only the affected cache entries, so drag commits stay
 * cheap even with hundreds of elements (connectors use the lookup to resolve
 * their attached endpoints).
 */
export function useElementsIndex(doc: Y.Doc): ElementsIndex {
  const elementsMap = getElementsMap(doc);
  const cacheRef = React.useRef(new Map<string, CanvasElement>());
  const [state, setState] = React.useState<{ ids: string[]; revision: number }>({
    ids: [],
    revision: 0,
  });

  React.useEffect(() => {
    const cache = cacheRef.current;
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
      elementsMap.forEach((value, key) => {
        if (!isYMap(value)) return;
        const element = readElementFromYMap(key, value);
        if (element) cache.set(key, element);
      });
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
      for (const event of events) {
        if (event.target === elementsMap) {
          const keysChanged = (event as unknown as { keysChanged?: Set<string> }).keysChanged;
          keysChanged?.forEach((key) => readKey(key));
        } else {
          const rootKey = event.path[0];
          if (typeof rootKey === "string") readKey(rootKey);
        }
      }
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
  }, [doc, elementsMap]);

  const lookup = React.useCallback<ElementLookup>((id) => cacheRef.current.get(id) ?? null, []);
  return { ids: state.ids, revision: state.revision, lookup };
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
