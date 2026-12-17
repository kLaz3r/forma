"use client";

import * as React from "react";
import { Circle, Ellipse, Image as KonvaImage, Label, Line, Rect, Tag, Text } from "react-konva";
import {
  buildConnectorMarkerShapes,
  getCanvasPalette,
  getImageCropPixels,
  isImageCropped,
  mapCanvasColor,
  polylineMidpoint,
  resolveConnectorMarkers,
  resolveConnectorPoints,
  roughClosedPolyline,
  roughEllipse,
  roughOpenPolyline,
  roughRoundedRectangle,
  sampleConnectorRoute,
  STICKY_PADDING,
  TEXT_LINE_HEIGHT,
  TEXT_PADDING,
  trimConnectorRoute,
  type CanvasElement,
  type CanvasThemeName,
  type ConnectorElement,
  type ElementLookup,
  type ElementStyle,
  type ImageElement,
  type RoughStroke,
} from "@forma/canvas-core";
import { getCanvasFontFamily } from "../hooks/use-elements";
import { assetUrl, getCachedAssetImage, loadAssetImage } from "../lib/asset-image";

export const PLACEHOLDER_TEXT = "Type something…";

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

function strokeProps(style: ElementStyle, fallbackColor: string): StrokeProps {
  const enabled = style.stroke !== "transparent" && style.strokeWidth > 0;
  const dash = dashFor(style);
  return {
    stroke: style.stroke === "transparent" ? fallbackColor : style.stroke,
    strokeWidth: style.strokeWidth,
    dash,
    strokeEnabled: enabled,
    lineCap: style.strokeStyle === "dotted" ? "round" : "butt",
  };
}

function RoughKonvaStrokes({
  strokes,
  color,
  strokeWidth,
  dash,
  closed = false,
  enabled = true,
}: {
  strokes: readonly RoughStroke[];
  color: string;
  strokeWidth: number;
  dash: number[] | undefined;
  closed?: boolean;
  enabled?: boolean;
}) {
  if (!enabled) return null;
  const width = Math.max(1, strokeWidth);
  return (
    <>
      {strokes.map((stroke, index) => (
        <Line
          key={index}
          points={stroke.flatMap((point) => [point.x, point.y])}
          closed={closed}
          stroke={color}
          strokeWidth={width}
          dash={dash}
          lineCap="round"
          lineJoin="round"
          opacity={index > 0 ? 0.72 : 1}
          hitStrokeWidth={Math.max(14, strokeWidth + 10)}
          perfectDrawEnabled={false}
        />
      ))}
    </>
  );
}

/** Renders the visual body of an element in its local coordinate space. */
export function ElementContent({
  element,
  lookup,
  selected = false,
  editing = false,
  theme = "light",
  sketch = false,
}: {
  element: CanvasElement;
  lookup: ElementLookup;
  selected?: boolean;
  editing?: boolean;
  theme?: CanvasThemeName;
  sketch?: boolean;
}) {
  const palette = getCanvasPalette(theme);
  if (element.type === "connector") {
    return (
      <ConnectorContent
        element={element}
        lookup={lookup}
        selected={selected}
        theme={theme}
        sketch={sketch}
      />
    );
  }
  if (element.type === "image") {
    return <ImageElementContent element={element} theme={theme} />;
  }

  const style: ElementStyle = {
    ...element.style,
    fill: mapCanvasColor(element.style.fill, theme),
    stroke: mapCanvasColor(element.style.stroke, theme),
    textColor: mapCanvasColor(element.style.textColor, theme),
  };
  const stroke = strokeProps(style, palette.connectorFallbackStroke);
  const width = element.width;
  const height = element.height;
  const fontFamily = getCanvasFontFamily();
  const konvaFontStyle =
    [style.fontStyle === "italic" ? "italic" : "", style.fontWeight === "bold" ? "bold" : ""]
      .filter(Boolean)
      .join(" ") || "normal";
  const textDecoration = style.textDecoration === "underline" ? "underline" : "";

  switch (element.type) {
    case "rectangle": {
      if (sketch) {
        return (
          <>
            <Rect
              x={0}
              y={0}
              width={width}
              height={height}
              fill={style.fill === "transparent" ? undefined : style.fill}
              fillEnabled={style.fill !== "transparent"}
              cornerRadius={6}
              strokeEnabled={false}
              shadowColor={style.fill === "transparent" ? undefined : palette.shadowColor}
              shadowBlur={style.fill === "transparent" ? 0 : 4}
              shadowOpacity={theme === "dark" ? 0.22 : 0.06}
              shadowOffsetY={1}
              perfectDrawEnabled={false}
            />
            <RoughKonvaStrokes
              strokes={roughRoundedRectangle(0, 0, width, height, 6, element.id)}
              color={stroke.stroke}
              strokeWidth={stroke.strokeWidth}
              dash={stroke.dash}
              closed
              enabled={stroke.strokeEnabled}
            />
          </>
        );
      }
      return (
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill={style.fill === "transparent" ? undefined : style.fill}
          fillEnabled={style.fill !== "transparent"}
          cornerRadius={6}
          {...stroke}
          shadowColor={style.fill === "transparent" ? undefined : palette.shadowColor}
          shadowBlur={style.fill === "transparent" ? 0 : 4}
          shadowOpacity={theme === "dark" ? 0.22 : 0.06}
          shadowOffsetY={1}
          perfectDrawEnabled={false}
        />
      );
    }
    case "ellipse":
      if (sketch) {
        return (
          <>
            <Ellipse
              x={width / 2}
              y={height / 2}
              radiusX={width / 2}
              radiusY={height / 2}
              fill={style.fill === "transparent" ? undefined : style.fill}
              fillEnabled={style.fill !== "transparent"}
              strokeEnabled={false}
              perfectDrawEnabled={false}
            />
            <RoughKonvaStrokes
              strokes={roughEllipse(width / 2, height / 2, width / 2, height / 2, element.id)}
              color={stroke.stroke}
              strokeWidth={stroke.strokeWidth}
              dash={stroke.dash}
              closed
              enabled={stroke.strokeEnabled}
            />
          </>
        );
      }
      return (
        <Ellipse
          x={width / 2}
          y={height / 2}
          radiusX={width / 2}
          radiusY={height / 2}
          fill={style.fill === "transparent" ? undefined : style.fill}
          fillEnabled={style.fill !== "transparent"}
          {...stroke}
          perfectDrawEnabled={false}
        />
      );
    case "diamond": {
      if (sketch) {
        return (
          <>
            <Line
              points={[width / 2, 0, width, height / 2, width / 2, height, 0, height / 2]}
              closed
              fill={style.fill === "transparent" ? undefined : style.fill}
              fillEnabled={style.fill !== "transparent"}
              strokeEnabled={false}
              perfectDrawEnabled={false}
            />
            <RoughKonvaStrokes
              strokes={roughClosedPolyline(
                [
                  { x: width / 2, y: 0 },
                  { x: width, y: height / 2 },
                  { x: width / 2, y: height },
                  { x: 0, y: height / 2 },
                ],
                element.id,
              )}
              color={stroke.stroke}
              strokeWidth={stroke.strokeWidth}
              dash={stroke.dash}
              closed
              enabled={stroke.strokeEnabled}
            />
          </>
        );
      }
      return (
        <Line
          points={[width / 2, 0, width, height / 2, width / 2, height, 0, height / 2]}
          closed
          fill={style.fill === "transparent" ? undefined : style.fill}
          fillEnabled={style.fill !== "transparent"}
          {...stroke}
          lineJoin="round"
          perfectDrawEnabled={false}
        />
      );
    }
    case "text": {
      const showPlaceholder = element.text.length === 0;
      return (
        <Text
          x={0}
          y={0}
          width={width}
          height={height}
          text={editing ? "" : showPlaceholder ? PLACEHOLDER_TEXT : element.text}
          fill={editing ? "transparent" : showPlaceholder ? palette.placeholder : style.textColor}
          fontSize={style.fontSize}
          fontFamily={fontFamily}
          fontStyle={konvaFontStyle}
          textDecoration={textDecoration}
          align={style.textAlign}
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
            fill={style.fill === "transparent" ? palette.stickyFallbackFill : style.fill}
            cornerRadius={8}
            {...(sketch ? { strokeEnabled: false } : stroke)}
            shadowColor={palette.shadowColor}
            shadowBlur={10}
            shadowOpacity={theme === "dark" ? 0.35 : 0.12}
            shadowOffsetY={3}
            perfectDrawEnabled={false}
          />
          {sketch ? (
            <RoughKonvaStrokes
              strokes={roughRoundedRectangle(0, 0, width, height, 8, element.id)}
              color={stroke.stroke}
              strokeWidth={stroke.strokeWidth}
              dash={stroke.dash}
              closed
              enabled={stroke.strokeEnabled}
            />
          ) : null}
          {editing ? null : (
            <Text
              x={0}
              y={0}
              width={width}
              height={height}
              text={element.text.length === 0 ? PLACEHOLDER_TEXT : element.text}
              fill={element.text.length === 0 ? palette.placeholder : style.textColor}
              fontSize={style.fontSize}
              fontFamily={fontFamily}
              fontStyle={konvaFontStyle}
              textDecoration={textDecoration}
              align={style.textAlign}
              lineHeight={TEXT_LINE_HEIGHT}
              padding={STICKY_PADDING}
              wrap="word"
              ellipsis={false}
              perfectDrawEnabled={false}
            />
          )}
        </>
      );
    case "frame": {
      const frameLabel = element.name?.trim() || "Frame";
      const frameStroke = selected
        ? palette.selection
        : style.stroke === "transparent"
          ? palette.frameStroke
          : style.stroke;
      return (
        <>
          <Rect
            x={0}
            y={0}
            width={width}
            height={height}
            fill={style.fill === "transparent" ? undefined : style.fill}
            fillEnabled={style.fill !== "transparent"}
            cornerRadius={8}
            stroke={frameStroke}
            strokeWidth={Math.max(1, style.strokeWidth)}
            strokeEnabled={!sketch}
            dash={selected ? undefined : dashFor(style)}
            perfectDrawEnabled={false}
          />
          {sketch ? (
            <RoughKonvaStrokes
              strokes={roughRoundedRectangle(0, 0, width, height, 8, element.id)}
              color={frameStroke}
              strokeWidth={style.strokeWidth}
              dash={selected ? undefined : dashFor(style)}
              closed
            />
          ) : null}
          <Text
            x={8}
            y={-24}
            text={frameLabel}
            fill={selected ? palette.selection : palette.frameLabel}
            fontSize={13}
            fontFamily={fontFamily}
            fontStyle="bold"
            perfectDrawEnabled={false}
          />
        </>
      );
    }
    case "freehand": {
      const sp = stroke;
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

function ImageElementContent({
  element,
  theme = "light",
}: {
  element: ImageElement;
  theme?: CanvasThemeName;
}) {
  const palette = getCanvasPalette(theme);
  const url = assetUrl(element.assetId);
  const [image, setImage] = React.useState<HTMLImageElement | null>(() =>
    getCachedAssetImage(url),
  );
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const cached = getCachedAssetImage(url);
    if (cached) {
      setImage(cached);
      setError(false);
      return;
    }
    setError(false);
    loadAssetImage(url)
      .then((loaded) => {
        if (active) setImage(loaded);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (image) {
    return (
      <KonvaImage
        image={image}
        x={0}
        y={0}
        width={element.width}
        height={element.height}
        crop={isImageCropped(element) ? getImageCropPixels(element) : undefined}
        cornerRadius={4}
        perfectDrawEnabled={false}
      />
    );
  }
  return (
    <>
      <Rect
        x={0}
        y={0}
        width={element.width}
        height={element.height}
        fill={palette.skeletonFill}
        cornerRadius={4}
        stroke={palette.skeletonStroke}
        strokeWidth={1}
        dash={[6, 4]}
        perfectDrawEnabled={false}
      />
      <Text
        x={0}
        y={0}
        width={element.width}
        height={element.height}
        text={error ? "Image unavailable" : "Loading image…"}
        align="center"
        verticalAlign="middle"
        fontSize={13}
        fill={palette.skeletonText}
        listening={false}
        perfectDrawEnabled={false}
      />
    </>
  );
}

export function ConnectorContent({
  element,
  lookup,
  selected = false,
  theme = "light",
  sketch = false,
}: {
  element: ConnectorElement;
  lookup: ElementLookup;
  selected?: boolean;
  theme?: CanvasThemeName;
  sketch?: boolean;
}) {
  const palette = getCanvasPalette(theme);
  const { start, end } = resolveConnectorPoints(element, lookup);
  const style: ElementStyle = {
    ...element.style,
    fill: mapCanvasColor(element.style.fill, theme),
    stroke: mapCanvasColor(element.style.stroke, theme),
    textColor: mapCanvasColor(element.style.textColor, theme),
  };
  const color =
    style.stroke === "transparent" ? palette.connectorFallbackStroke : style.stroke;
  const dash = dashFor(style);
  const markers = resolveConnectorMarkers(element);
  const fullRoute = sampleConnectorRoute(start, end, element.routing);
  const route = trimConnectorRoute(
    fullRoute,
    markers.start,
    markers.end,
    style.strokeWidth,
  );
  const points = route.flatMap((point) => [point.x, point.y]);
  const fullPoints = fullRoute.flatMap((point) => [point.x, point.y]);
  const markerShapes = buildConnectorMarkerShapes(
    fullRoute,
    markers.start,
    markers.end,
    style.strokeWidth,
  );
  const label = element.label?.trim() ?? "";
  const labelFontSize = 12;
  const labelWidth = label.length * labelFontSize * 0.62 + 14;
  const labelMid = label ? polylineMidpoint(fullRoute) : null;
  const lineWidth = Math.max(1, style.strokeWidth);
  return (
    <>
      {selected ? (
        <Line
          points={fullPoints}
          stroke={palette.selectionSoft}
          strokeWidth={style.strokeWidth + 10}
          opacity={0.22}
          lineCap="round"
          lineJoin="round"
          listening={false}
          perfectDrawEnabled={false}
        />
      ) : null}
      {sketch ? (
        roughOpenPolyline(
          route,
          element.id,
          Math.max(0.7, Math.min(1.5, style.strokeWidth * 0.3 + 0.6)),
        ).map((stroke, index) => (
          <Line
            key={`sketch-${index}`}
            points={stroke.flatMap((point) => [point.x, point.y])}
            stroke={color}
            strokeWidth={lineWidth}
            dash={dash}
            lineCap="round"
            lineJoin="round"
            opacity={index > 0 ? 0.72 : 1}
            hitStrokeWidth={Math.max(18, style.strokeWidth + 14)}
            perfectDrawEnabled={false}
          />
        ))
      ) : (
        <Line
          points={points}
          stroke={color}
          strokeWidth={lineWidth}
          dash={dash}
          lineCap="round"
          lineJoin="round"
          hitStrokeWidth={Math.max(18, style.strokeWidth + 14)}
          perfectDrawEnabled={false}
        />
      )}
      {markerShapes.map((shape, index) => {
        if (shape.kind === "circle" && shape.center && shape.radius) {
          return (
            <Circle
              key={`marker-${index}`}
              x={shape.center.x}
              y={shape.center.y}
              radius={shape.radius}
              fill={color}
              perfectDrawEnabled={false}
            />
          );
        }
        if (shape.kind === "line" && shape.points) {
          return (
            <Line
              key={`marker-${index}`}
              points={shape.points.flatMap((point) => [point.x, point.y])}
              stroke={color}
              strokeWidth={lineWidth}
              lineCap="round"
              perfectDrawEnabled={false}
            />
          );
        }
        if (shape.kind === "polygon" && shape.points) {
          return (
            <Line
              key={`marker-${index}`}
              points={shape.points.flatMap((point) => [point.x, point.y])}
              closed
              fill={shape.filled ? color : undefined}
              fillEnabled={shape.filled}
              stroke={color}
              strokeWidth={lineWidth}
              lineJoin="round"
              perfectDrawEnabled={false}
            />
          );
        }
        return null;
      })}
      {label && labelMid ? (
        <Label
          x={labelMid.x - labelWidth / 2}
          y={labelMid.y - labelFontSize / 2 - 4}
          listening={false}
        >
          <Tag
            fill={palette.labelFill}
            stroke={palette.labelStroke}
            strokeWidth={1}
            cornerRadius={4}
            listening={false}
            perfectDrawEnabled={false}
          />
          <Text
            text={label}
            fill={palette.labelText}
            fontSize={labelFontSize}
            padding={4}
            listening={false}
          />
        </Label>
      ) : null}
    </>
  );
}
