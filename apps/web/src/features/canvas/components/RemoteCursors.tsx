"use client";

import * as React from "react";
import { worldToScreen } from "@forma/canvas-core";
import { useCanvasStore } from "../store";

/** Live collaborator cursors, rendered as lightweight DOM overlays. */
export function RemoteCursors() {
  const presence = useCanvasStore((state) => state.presence);
  const viewport = useCanvasStore((state) => state.viewport);
  const stageSize = useCanvasStore((state) => state.stageSize);

  const withCursor = presence.filter((entry) => entry.state.cursor !== null);

  return (
    <div className="pointer-events-none absolute inset-0 z-overlay overflow-hidden" aria-hidden="true">
      {withCursor.map((entry) => {
        const cursor = entry.state.cursor;
        if (!cursor) return null;
        const screen = worldToScreen(cursor, viewport);
        if (
          screen.x < -40 ||
          screen.y < -40 ||
          screen.x > stageSize.width + 40 ||
          screen.y > stageSize.height + 40
        ) {
          return null;
        }
        const color = entry.state.user.color;
        const name = entry.state.user.name;
        return (
          <div
            key={entry.clientId}
            data-testid="remote-cursor"
            className="absolute left-0 top-0 will-change-transform"
            style={{ transform: `translate(${screen.x}px, ${screen.y}px)` }}
          >
            <svg width="20" height="22" viewBox="0 0 20 22" className="drop-shadow-sm">
              <path
                d="M2 1.5 L2 17.2 L6.3 13.1 L9.2 19.8 L12.1 18.5 L9.2 12.0 L15.2 12.0 Z"
                fill={color}
                stroke="#FFFFFF"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            <span
              className="absolute left-[15px] top-[17px] whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4 text-white shadow-sm"
              style={{ backgroundColor: color }}
            >
              {name}
            </span>
          </div>
        );
      })}
    </div>
  );
}
