import { expandRect } from "../geometry/rect";
import { sortForRender } from "../engine/ordering";
import {
  createLookup,
  getElementsBounds,
  resolveConnectorPoints,
  type ElementLookup,
} from "../objects/bounds";
import {
  buildConnectorMarkerShapes,
  polylineMidpoint,
  resolveConnectorMarkers,
  sampleConnectorRoute,
  trimConnectorRoute,
} from "../objects/connector-route";
import { getImageCropPixels, isImageCropped } from "../objects/image-crop";
import {
  roughClosedPolyline,
  roughEllipse,
  roughOpenPolyline,
  roughRoundedRectangle,
  type RoughStroke,
} from "../objects/rough";
import { STICKY_PADDING, TEXT_LINE_HEIGHT, TEXT_PADDING, wrapText } from "../objects/text-metrics";
import {
  getCanvasPalette,
  mapCanvasColor,
  type CanvasPalette,
  type CanvasThemeName,
} from "../objects/theme";
import {
  isConnectorElement,
  type CanvasElement,
  type ConnectorElement,
  type ElementStyle,
} from "../objects/types";

export interface SvgExportOptions {
  padding?: number;
  background?: string;
  fontFamily?: string;
  /** Rendering theme; defaults to light so exports stay consistent. */
  theme?: CanvasThemeName;
  /** Render shapes and connectors with hand-drawn rough strokes. */
  sketch?: boolean;
  /** Optional map of assetId -> href (data URI / URL) used for image elements. */
  images?: Record<string, string>;
}

export const DEFAULT_SVG_SIZE = { width: 800, height: 600 } as const;

export function serializeSvg(
  elements: readonly CanvasElement[],
  options: SvgExportOptions = {},
): string {
  const padding = options.padding ?? 32;
  const theme = options.theme ?? "light";
  const sketch = options.sketch ?? false;
  const palette = getCanvasPalette(theme);
  const background = options.background ?? palette.exportBackground;
  const fontFamily =
    options.fontFamily ??
    "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const sorted = sortForRender(elements.filter((element) => !element.hidden));
  const lookup = createLookup(sorted);
  const bounds = getElementsBounds(sorted, lookup);
  const region = bounds
    ? expandRect(bounds, padding)
    : { x: 0, y: 0, width: DEFAULT_SVG_SIZE.width, height: DEFAULT_SVG_SIZE.height };
  const width = Math.max(1, Math.ceil(region.width));
  const height = Math.max(1, Math.ceil(region.height));

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${num(region.x)} ${num(region.y)} ${width} ${height}">`,
  );
  parts.push(
    `<rect x="${num(region.x)}" y="${num(region.y)}" width="${width}" height="${height}" fill="${escapeAttr(background)}"/>`,
  );
  if (sorted.length === 0) {
    parts.push(
      `<text x="${num(region.x + width / 2)}" y="${num(region.y + height / 2)}" text-anchor="middle" font-family="${escapeAttr(fontFamily)}" font-size="20" fill="${palette.placeholder}">Empty board</text>`,
    );
  }
  for (const element of sorted) {
    parts.push(renderElement(element, lookup, fontFamily, theme, palette, sketch, options.images));
  }
  parts.push("</svg>");
  return parts.join("\n");
}

function fillOnly(style: ElementStyle): string {
  return `fill="${style.fill === "transparent" ? "none" : escapeAttr(style.fill)}" stroke="none"`;
}

function roughStrokesSvg(
  strokes: readonly RoughStroke[],
  style: ElementStyle,
  color: string | null,
  closed: boolean,
): string {
  if (!color || style.strokeWidth <= 0) return "";
  const dash = dashArray(style);
  const width = Math.max(1, style.strokeWidth);
  return strokes
    .map((stroke, index) => {
      const coordinates = stroke.map((point) => `${num(point.x)},${num(point.y)}`);
      if (closed && coordinates.length > 0) coordinates.push(coordinates[0] as string);
      return `<polyline points="${coordinates.join(" ")}" fill="none" stroke="${escapeAttr(color)}" stroke-width="${num(width)}"${dash ? ` stroke-dasharray="${dash}"` : ""} stroke-linecap="round" stroke-linejoin="round"${index > 0 ? ' stroke-opacity="0.72"' : ""}/>`;
    })
    .join("");
}

function renderElement(
  element: CanvasElement,
  lookup: ElementLookup,
  fontFamily: string,
  theme: CanvasThemeName,
  palette: CanvasPalette,
  sketch: boolean,
  images?: Record<string, string>,
): string {
  if (isConnectorElement(element)) return renderConnector(element, lookup, theme, palette, sketch);
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const transform =
    element.rotation !== 0 ? ` transform="rotate(${num(element.rotation)} ${num(cx)} ${num(cy)})"` : "";
  const style: ElementStyle = {
    ...element.style,
    fill: mapCanvasColor(element.style.fill, theme),
    stroke: mapCanvasColor(element.style.stroke, theme),
    textColor: mapCanvasColor(element.style.textColor, theme),
  };
  const paint = strokeAttributes(style);

  switch (element.type) {
    case "rectangle": {
      if (sketch) {
        const strokes = roughRoundedRectangle(
          element.x,
          element.y,
          element.width,
          element.height,
          6,
          element.id,
        );
        const color = style.stroke === "transparent" ? null : style.stroke;
        return withOpacity(
          `<g${transform}><rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" rx="6" ry="6" ${fillOnly(style)}/>${roughStrokesSvg(strokes, style, color, true)}</g>`,
          style.opacity,
        );
      }
      return withOpacity(
        `<rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" ${paint}${transform}/>`,
        style.opacity,
      );
    }
    case "ellipse": {
      if (sketch) {
        const strokes = roughEllipse(
          cx,
          cy,
          element.width / 2,
          element.height / 2,
          element.id,
        );
        const color = style.stroke === "transparent" ? null : style.stroke;
        return withOpacity(
          `<g${transform}><ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(element.width / 2)}" ry="${num(element.height / 2)}" ${fillOnly(style)}/>${roughStrokesSvg(strokes, style, color, true)}</g>`,
          style.opacity,
        );
      }
      return withOpacity(
        `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(element.width / 2)}" ry="${num(element.height / 2)}" ${paint}${transform}/>`,
        style.opacity,
      );
    }
    case "diamond": {
      const corners = [
        { x: cx, y: element.y },
        { x: element.x + element.width, y: cy },
        { x: cx, y: element.y + element.height },
        { x: element.x, y: cy },
      ];
      const points = corners.map((point) => `${num(point.x)},${num(point.y)}`).join(" ");
      if (sketch) {
        const strokes = roughClosedPolyline(corners, element.id);
        const color = style.stroke === "transparent" ? null : style.stroke;
        return withOpacity(
          `<g${transform}><polygon points="${points}" ${fillOnly(style)}/>${roughStrokesSvg(strokes, style, color, true)}</g>`,
          style.opacity,
        );
      }
      return withOpacity(
        `<polygon points="${points}" ${paint}${transform}/>`,
        style.opacity,
      );
    }
    case "text": {
      const lines = wrapText(element.text, style.fontSize, element.width - TEXT_PADDING * 2);
      return withOpacity(
        `<g${transform}>${textLines(
          lines,
          element.x + TEXT_PADDING,
          element.y + TEXT_PADDING,
          element.text.length === 0 ? palette.placeholder : style.textColor,
          style.fontSize,
          fontFamily,
          element.text.length === 0 ? "Type something…" : null,
          undefined,
          style,
          { x: element.x, width: element.width, padding: TEXT_PADDING },
        )}</g>`,
        style.opacity,
      );
    }
    case "sticky": {
      const innerWidth = Math.max(1, element.width - STICKY_PADDING * 2);
      const lines = wrapText(element.text, style.fontSize, innerWidth);
      const rect = sketch
        ? `<rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" rx="6" ry="6" ${fillOnly(style)}/>${roughStrokesSvg(
            roughRoundedRectangle(
              element.x,
              element.y,
              element.width,
              element.height,
              6,
              element.id,
            ),
            style,
            style.stroke === "transparent" ? null : style.stroke,
            true,
          )}`
        : `<rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" rx="6" ry="6" ${paint}/>`;
      const text = textLines(
        lines,
        element.x + STICKY_PADDING,
        element.y + STICKY_PADDING,
        style.textColor,
        style.fontSize,
        fontFamily,
        element.text.length === 0 ? "Type something…" : null,
        element.text.length === 0 ? palette.placeholder : undefined,
        style,
        { x: element.x, width: element.width, padding: STICKY_PADDING },
      );
      return withOpacity(`<g${transform}>${rect}${text}</g>`, style.opacity);
    }
    case "frame": {
      const label = element.name?.trim() || "Frame";
      const frameBody = sketch
        ? `<rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" rx="8" ry="8" ${fillOnly(style)}/>${roughStrokesSvg(
            roughRoundedRectangle(
              element.x,
              element.y,
              element.width,
              element.height,
              8,
              element.id,
            ),
            style,
            style.stroke === "transparent" ? palette.frameStroke : style.stroke,
            true,
          )}`
        : `<rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" rx="8" ry="8" ${paint}/>`;
      return withOpacity(
        `<g${transform}>${frameBody}<text x="${num(element.x + 8)}" y="${num(element.y - 8)}" font-family="${escapeAttr(fontFamily)}" font-size="13" font-weight="bold" fill="${palette.frameLabel}">${escapeXml(label)}</text></g>`,
        style.opacity,
      );
    }
    case "freehand": {
      const commands: string[] = [];
      for (let i = 0; i < element.points.length; i += 2) {
        const px = element.x + (element.points[i] ?? 0);
        const py = element.y + (element.points[i + 1] ?? 0);
        commands.push(`${i === 0 ? "M" : "L"}${num(px)} ${num(py)}`);
      }
      return withOpacity(
        `<path d="${commands.join(" ")}" fill="none" ${strokeOnly(style)} stroke-linecap="round" stroke-linejoin="round"${transform}/>`,
        style.opacity,
      );
    }
    case "image": {
      const href = images?.[element.assetId];
      if (!href) {
        return withOpacity(
          `<g${transform}><rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" rx="4" fill="${palette.skeletonFill}" stroke="${palette.skeletonStroke}" stroke-width="1"/><text x="${num(element.x + element.width / 2)}" y="${num(element.y + element.height / 2)}" text-anchor="middle" font-family="${escapeAttr(fontFamily)}" font-size="13" fill="${palette.skeletonText}">Image</text></g>`,
          style.opacity,
        );
      }
      if (!isImageCropped(element)) {
        return withOpacity(
          `<image href="${escapeAttr(href)}" x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" preserveAspectRatio="none"${transform}/>`,
          style.opacity,
        );
      }
      const crop = getImageCropPixels(element);
      return withOpacity(
        `<g${transform}><svg x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" viewBox="${num(crop.x)} ${num(crop.y)} ${num(crop.width)} ${num(crop.height)}" preserveAspectRatio="none" overflow="hidden"><image href="${escapeAttr(href)}" x="0" y="0" width="${num(element.naturalWidth)}" height="${num(element.naturalHeight)}" preserveAspectRatio="none"/></svg></g>`,
        style.opacity,
      );
    }
  }
}

function withOpacity(content: string, opacity: number): string {
  return opacity >= 1 ? content : `<g opacity="${num(opacity)}">${content}</g>`;
}

function renderConnector(
  element: ConnectorElement,
  lookup: ElementLookup,
  theme: CanvasThemeName,
  palette: CanvasPalette,
  sketch: boolean,
): string {
  const { start, end } = resolveConnectorPoints(element, lookup);
  const style: ElementStyle = {
    ...element.style,
    fill: mapCanvasColor(element.style.fill, theme),
    stroke: mapCanvasColor(element.style.stroke, theme),
    textColor: mapCanvasColor(element.style.textColor, theme),
  };
  const routing = element.routing ?? "straight";
  const color =
    style.stroke === "transparent" ? palette.connectorFallbackStroke : style.stroke;
  const markers = resolveConnectorMarkers(element);
  const fullRoute = sampleConnectorRoute(start, end, routing);
  const route = trimConnectorRoute(
    fullRoute,
    markers.start,
    markers.end,
    style.strokeWidth,
  );
  const parts: string[] = [];
  if (sketch) {
    const roughStrokes = roughOpenPolyline(
      route,
      element.id,
      Math.max(0.7, Math.min(1.5, style.strokeWidth * 0.3 + 0.6)),
    );
    const dash = dashArray(style);
    const strokeWidth = Math.max(1, style.strokeWidth);
    for (const [index, stroke] of roughStrokes.entries()) {
      const points = stroke.map((point) => `${num(point.x)},${num(point.y)}`).join(" ");
      parts.push(
        `<polyline points="${points}" fill="none" stroke="${escapeAttr(color)}" stroke-width="${num(strokeWidth)}"${dash ? ` stroke-dasharray="${dash}"` : ""} stroke-linecap="round" stroke-linejoin="round"${index > 0 ? ' stroke-opacity="0.72"' : ""}/>`,
      );
    }
  } else if (routing === "straight" && route.length >= 2) {
    const first = route[0] as { x: number; y: number };
    const last = route[route.length - 1] as { x: number; y: number };
    parts.push(
      `<line x1="${num(first.x)}" y1="${num(first.y)}" x2="${num(last.x)}" y2="${num(last.y)}" ${strokeOnly(style)} stroke-linecap="round"/>`,
    );
  } else {
    const points = route.map((point) => `${num(point.x)},${num(point.y)}`).join(" ");
    parts.push(
      `<polyline points="${points}" fill="none" ${strokeOnly(style)} stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  }

  const markerShapes = buildConnectorMarkerShapes(
    fullRoute,
    markers.start,
    markers.end,
    style.strokeWidth,
  );
  const lineWidth = Math.max(1, style.strokeWidth);
  for (const shape of markerShapes) {
    if (shape.kind === "circle" && shape.center && shape.radius) {
      parts.push(
        `<circle cx="${num(shape.center.x)}" cy="${num(shape.center.y)}" r="${num(shape.radius)}" fill="${escapeAttr(color)}"/>`,
      );
    } else if (shape.kind === "line" && shape.points) {
      const a = shape.points[0] as { x: number; y: number };
      const b = shape.points[1] as { x: number; y: number };
      parts.push(
        `<line x1="${num(a.x)}" y1="${num(a.y)}" x2="${num(b.x)}" y2="${num(b.y)}" stroke="${escapeAttr(color)}" stroke-width="${num(lineWidth)}" stroke-linecap="round"/>`,
      );
    } else if (shape.kind === "polygon" && shape.points) {
      const points = shape.points.map((point) => `${num(point.x)},${num(point.y)}`).join(" ");
      parts.push(
        shape.filled
          ? `<polygon points="${points}" fill="${escapeAttr(color)}"/>`
          : `<polygon points="${points}" fill="none" stroke="${escapeAttr(color)}" stroke-width="${num(lineWidth)}" stroke-linejoin="round"/>`,
      );
    }
  }

  const label = element.label?.trim() ?? "";
  if (label.length > 0) {
    const mid = polylineMidpoint(fullRoute);
    const fontSize = 12;
    const width = label.length * fontSize * 0.62 + 16;
    const height = 22;
    parts.push(
      `<rect x="${num(mid.x - width / 2)}" y="${num(mid.y - height / 2)}" width="${num(width)}" height="${height}" rx="4" fill="${palette.labelFill}" stroke="${palette.labelStroke}" stroke-width="1"/>`,
      `<text x="${num(mid.x)}" y="${num(mid.y + 4)}" text-anchor="middle" font-family="Inter, ui-sans-serif, system-ui, sans-serif" font-size="${fontSize}" fill="${palette.labelText}">${escapeXml(label)}</text>`,
    );
  }
  return withOpacity(parts.join(""), style.opacity);
}

function textLines(
  lines: readonly string[],
  x: number,
  y: number,
  color: string,
  fontSize: number,
  fontFamily: string,
  placeholder: string | null,
  placeholderColor?: string,
  style?: ElementStyle,
  box?: { x: number; width: number; padding: number },
): string {
  const lineHeight = fontSize * TEXT_LINE_HEIGHT;
  const visible = placeholder ? [placeholder] : lines;
  const fill = placeholder ? (placeholderColor ?? color) : color;
  const align = style?.textAlign ?? "left";
  const anchor = align === "center" ? "middle" : align === "right" ? "end" : "start";
  const lineX =
    align === "center" && box
      ? box.x + box.width / 2
      : align === "right" && box
        ? box.x + box.width - box.padding
        : x;
  const tspans = visible
    .map((line, index) => {
      const baseline = y + fontSize * 0.95 + index * lineHeight;
      return `<tspan x="${num(lineX)}" y="${num(baseline)}">${escapeXml(line.length > 0 ? line : " ")}</tspan>`;
    })
    .join("");
  const weight = style?.fontWeight === "bold" ? ` font-weight="bold"` : "";
  const italic = style?.fontStyle === "italic" ? ` font-style="italic"` : "";
  const decoration =
    style?.textDecoration === "underline" ? ` text-decoration="underline"` : "";
  const textAnchor = anchor !== "start" ? ` text-anchor="${anchor}"` : "";
  return `<text font-family="${escapeAttr(fontFamily)}" font-size="${num(fontSize)}" fill="${escapeAttr(fill)}"${weight}${italic}${decoration}${textAnchor} xml:space="preserve">${tspans}</text>`;
}

function strokeAttributes(style: ElementStyle): string {
  const dash = dashArray(style);
  return [
    `fill="${style.fill === "transparent" ? "none" : escapeAttr(style.fill)}"`,
    `stroke="${style.stroke === "transparent" ? "none" : escapeAttr(style.stroke)}"`,
    `stroke-width="${num(style.strokeWidth)}"`,
    dash ? `stroke-dasharray="${dash}"` : "",
    style.strokeStyle === "dotted" ? `stroke-linecap="round"` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function strokeOnly(style: ElementStyle): string {
  const dash = dashArray(style);
  return [
    `stroke="${escapeAttr(style.stroke === "transparent" ? "#1F2937" : style.stroke)}"`,
    `stroke-width="${num(style.strokeWidth)}"`,
    dash ? `stroke-dasharray="${dash}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function dashArray(style: ElementStyle): string | null {
  if (style.strokeStyle === "solid" || style.strokeWidth === 0) return null;
  if (style.strokeStyle === "dashed") {
    return `${num(Math.max(4, style.strokeWidth * 4))} ${num(Math.max(3, style.strokeWidth * 3))}`;
  }
  return `${num(style.strokeWidth)} ${num(Math.max(3, style.strokeWidth * 2.5))}`;
}

function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const escapeAttr = escapeXml;
