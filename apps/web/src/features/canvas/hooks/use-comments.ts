"use client";

import * as React from "react";
import type * as Y from "yjs";
import {
  getCommentsMap,
  materializeComments,
  type CommentThread,
} from "@forma/canvas-core";

/** Subscribes to the board's collaborative comment threads. */
export function useDocComments(doc: Y.Doc): CommentThread[] {
  const commentsMap = getCommentsMap(doc);
  const versionRef = React.useRef<{ map: object; version: number }>({
    map: commentsMap,
    version: 0,
  });
  const subscribe = React.useCallback(
    (onStoreChange: () => void) => {
      const handler = () => {
        versionRef.current = {
          map: commentsMap,
          version: versionRef.current.version + 1,
        };
        onStoreChange();
      };
      commentsMap.observeDeep(handler);
      return () => commentsMap.unobserveDeep(handler);
    },
    [commentsMap],
  );
  const getSnapshot = React.useCallback(
    () => (versionRef.current.map === commentsMap ? versionRef.current.version : 0),
    [commentsMap],
  );
  const version = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return React.useMemo(() => {
    void version;
    return materializeComments(doc);
  }, [doc, version]);
}
