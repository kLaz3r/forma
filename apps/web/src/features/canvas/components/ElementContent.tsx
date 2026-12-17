"use client";

import * as React from "react";
import { Arrow, Ellipse, Line, Rect, Text } from "react-konva";
import {
  resolveConnectorPoints,
  STICKY_PADDING,
  TEXT_LINE_HEIGHT,
  TEXT_PADDING,
  type CanvasElement,
  type ConnectorElement,
  type ElementLookup,
  type ElementStyle,
} from "@forma/canvas-core";
import { getCanvasFontFamily } from "../hooks/use-elements";

export const PLACEHOLDER_TEXT = "Type something…";
export const PLACEHOLDER_COLOR = "#94A3B8";
export const SELECTION_COLOR = "#6366F1";

export function dashFor(style: Pick<ElementStyle, "strokeStyle" | "strokeWidth">): number[] | undefined {
  if (style.strokeStyle === "solid" || style.strokeWidth <= 0) return undefined;
  const width = style.strokeWidth;
  if (style.strokeStyle === "dashed") return [Math.max(4, width * 4), Math.max(3, width * 3)];
  return [Math.max(1, width * 0.6), Math.max(3, width * 2.2)];
}

interface StrokeProps {
  stroke: string;
  strokeWidth: number;
  dash: number[] | undefined;
  strokeEnabled: boolean;
  lineCap?: "butt" | "round" | "square";
}

function strokeProps(style: ElementStyle): StrokeProps {
  const enabled = style.stroke !== "transparent" && style.strokeWidth > 0;
  const dash = dashFor(style);
  return {
    stroke: style.stroke === "transparent" ? "#1F2937" : style.stroke,
    strokeWidth: style.strokeWidth,
    dash,
    strokeEnabled: enabled,
    lineCap: style.strokeStyle === "dotted" ? "round" : "butt",
  };
}

/** Renders the visual body of an element in its local coordinate space. */
export function ElementContent({
  element,
  lookup,
  selected = false,
  editing = false,
}: {
  element: CanvasElement;
  lookup: ElementLookup;
  selected?: boolean;
  editing?: boolean;
}) {
  if (element.type === "connector") {
    return <ConnectorContent element={element} lookup={lookup} selected={selected} />;
  }

  const style = element.style;
  const width = element.width;
  const height = element.height;
  const fontFamily = getCanvasFontFamily();

  switch (element.type) {
    case "rectangle":
      return (
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill={style.fill === "transparent" ? undefined : style.fill}
          fillEnabled={style.fill !== "transparent"}
          cornerRadius={6}
          {...strokeProps(style)}
          shadowColor={style.fill === "transparent" ? undefined : "#0F172A"}
          shadowBlur={style.fill === "transparent" ? 0 : 4}
          shadowOpacity={0.06}
          shadowOffsetY={1}
          perfectDrawEnabled={false}
        />
      );
    case "ellipse":
      return (
        <Ellipse
          x={width / 2}
          y={height / 2}
          radiusX={width / 2}
          radiusY={height / 2}
          fill={style.fill === "transparent" ? undefined : style.fill}
          fillEnabled={style.fill !== "transparent"}
          {...strokeProps(style)}
          perfectDrawEnabled={false}
        />
      );
    case "diamond":
      return (
        <Line
          points={[width / 2, 0, width, height / 2, width / 2, height, 0, height / 2]}
          closed
          fill={style.fill === "transparent" ? undefined : style.fill}
          fillEnabled={style.fill !== "transparent"}
          {...strokeProps(style)}
          lineJoin="round"
          perfectDrawEnabled={false}
        />
      );
    case "text": {
      const showPlaceholder = element.text.length === 0;
      return (
        <Text
          x={0}
          y={0}
          width={width}
          height={height}
          text={editing ? "" : showPlaceholder ? PLACEHOLDER_TEXT : element.text}
          fill={editing ? "transparent" : showPlaceholder ? PLACEHOLDER_COLOR : style.textColor}
          fontSize={style.fontSize}
          fontFamily={fontFamily}
          fontStyle="normal"
          lineHeight={TEXT_LINE_HEIGHT}
          padding={TEXT_PADDING}
          wrap="word"
          ellipsis={false}
          perfectDrawEnabled={false}
        />
      );
    }
    case "sticky":
      return (
        <>
          <Rect
            x={0}
            y={0}
            width={width}
            height={height}
            fill={style.fill === "transparent" ? "#FEF3C7" : style.fill}
            cornerRadius={8}
            {...strokeProps(style)}
            shadowColor="#0F172A"
            shadowBlur={10}
            shadowOpacity={0.12}
            shadowOffsetY={3}
            perfectDrawEnabled={false}
          />
          {editing ? null : (
            <Text
              x={0}
              y={0}
              width={width}
              height={height}
              text={element.text.length === 0 ? PLACEHOLDER_TEXT : element.text}
              fill={element.text.length === 0 ? PLACEHOLDER_COLOR : style.textColor}
              fontSize={style.fontSize}
              fontFamily={fontFamily}
              lineHeight={TEXT_LINE_HEIGHT}
              padding={STICKY_PADDING}
              wrap="word"
              ellipsis={false}
              perfectDrawEnabled={false}
            />
          )}
        </>
      );
    case "freehand": {
      const sp = strokeProps(style);
      const lineCap = style.strokeStyle === "dotted" ? "round" : "round";
      return (
        <Line
          points={element.points}
          x={0}
          y={0}
          fill="transparent"
          stroke={sp.stroke}
          strokeWidth={Math.max(1, style.strokeWidth)}
          dash={sp.dash}
          lineCap={lineCap}
          lineJoin="round"
          tension={0.35}
          hitStrokeWidth={Math.max(18, style.strokeWidth + 14)}
          perfectDrawEnabled={false}
        />
      );
    }
  }
}

export function ConnectorContent({
  element,
  lookup,
  selected = false,
}: {
  element: ConnectorElement;
  lookup: ElementLookup;
  selected?: boolean;
}) {
  const { start, end } = resolveConnectorPoints(element, lookup);
  const style = element.style;
  const color = style.stroke === "transparent" ? "#1F2937" : style.stroke;
  const dash = dashFor(style);
  const head = 10 + style.strokeWidth * 2;
  const points = [start.x, start.y, end.x, end.y];
  return (
    <>
      {selected ? (
        <Line
          points={points}
          stroke={SELECTION_COLOR}
          strokeWidth={style.strokeWidth + 10}
          opacity={0.22}
          lineCap="round"
          listening={false}
          perfectDrawEnabled={false}
        />
      ) : null}
      <Arrow
        points={points}
        stroke={color}
        fill={color}
        strokeWidth={Math.max(1, style.strokeWidth)}
        dash={dash}
        lineCap={style.strokeStyle === "dotted" ? "round" : "round"}
        lineJoin="round"
        pointerAtBeginning={element.startArrow}
        pointerAtEnding={element.endArrow}
        pointerLength={head}
        pointerWidth={head * 0.9}
        hitStrokeWidth={Math.max(18, style.strokeWidth + 14)}
        perfectDrawEnabled={false}
      />
    </>
  );
}
