"use client";

import * as React from "react";
import { Group, Label, Rect, Tag, Text } from "react-konva";
import {
  getElementBounds,
  lookupFromElements,
  type Rect as WorldRect,
} from "@forma/canvas-core";
import type { PresenceEntry } from "@forma/collaboration/awareness";
import { useDocElements } from "../hooks/use-elements";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

/**
 * Coloured outlines around elements selected by collaborators. Awareness
 * already carries the remote selection ids; this renders them in world space
 * on the non-interactive overlay layer.
 */
export function RemoteSelections() {
  const presence = useCanvasStore((state) => state.presence);
  const entries = React.useMemo(
    () => presence.filter((entry) => entry.state.selection.length > 0),
    [presence],
  );
  if (entries.length === 0) return null;
  return <RemoteSelectionOverlay entries={entries} />;
}

function RemoteSelectionOverlay({ entries }: { entries: PresenceEntry[] }) {
  const runtime = useBoardRuntime();
  const scale = useCanvasStore((state) => state.viewport.scale);
  const elements = useDocElements(runtime.doc);

  const items = React.useMemo(() => {
    const byId = new Map(elements.map((element) => [element.id, element]));
    const lookup = lookupFromElements(elements);
    const result: Array<{
      clientId: number;
      color: string;
      name: string;
      rects: WorldRect[];
      labelRect: WorldRect;
    }> = [];
    for (const entry of entries) {
      const rects: WorldRect[] = [];
      for (const id of entry.state.selection) {
        const element = byId.get(id);
        if (!element) continue;
        rects.push(getElementBounds(element, lookup));
      }
      if (rects.length === 0) continue;
      const labelRect = rects.reduce((top, rect) => (rect.y < top.y ? rect : top), rects[0] as WorldRect);
      result.push({
        clientId: entry.clientId,
        color: entry.state.user.color,
        name: entry.state.user.name,
        rects,
        labelRect,
      });
    }
    return result;
  }, [entries, elements]);

  const strokeWidth = 1.5 / scale;
  const dash = [6 / scale, 4 / scale];
  const labelFontSize = 11 / scale;

  return (
    <Group listening={false}>
      {items.map((item) => (
        <Group key={item.clientId} listening={false}>
          {item.rects.map((rect, index) => (
            <Rect
              key={index}
              x={rect.x}
              y={rect.y}
              width={rect.width}
              height={rect.height}
              stroke={item.color}
              strokeWidth={strokeWidth * 1.4}
              dash={dash}
              cornerRadius={4 / scale}
              listening={false}
              perfectDrawEnabled={false}
            />
          ))}
          <Label
            x={item.labelRect.x}
            y={item.labelRect.y - labelFontSize * 2.2}
            listening={false}
          >
            <Tag
              fill={item.color}
              cornerRadius={4 / scale}
              listening={false}
              perfectDrawEnabled={false}
            />
            <Text
              text={item.name}
              fill="#FFFFFF"
              fontSize={labelFontSize}
              fontStyle="600"
              padding={4 / scale}
              listening={false}
            />
          </Label>
        </Group>
      ))}
    </Group>
  );
}
