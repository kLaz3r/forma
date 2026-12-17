import { expandRect } from "../geometry/rect";
import { compareByZ } from "../engine/ordering";
import {
  createLookup,
  getElementsBounds,
  resolveConnectorPoints,
  type ElementLookup,
} from "../objects/bounds";
import { STICKY_PADDING, TEXT_LINE_HEIGHT, TEXT_PADDING, wrapText } from "../objects/text-metrics";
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
}

export const DEFAULT_SVG_SIZE = { width: 800, height: 600 } as const;

export function serializeSvg(
  elements: readonly CanvasElement[],
  options: SvgExportOptions = {},
): string {
  const padding = options.padding ?? 32;
  const background = options.background ?? "#FFFFFF";
  const fontFamily =
    options.fontFamily ??
    "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const sorted = [...elements].sort(compareByZ);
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
      `<text x="${num(region.x + width / 2)}" y="${num(region.y + height / 2)}" text-anchor="middle" font-family="${escapeAttr(fontFamily)}" font-size="20" fill="#94A3B8">Empty board</text>`,
    );
  }
  for (const element of sorted) {
    parts.push(renderElement(element, lookup, fontFamily));
  }
  parts.push("</svg>");
  return parts.join("\n");
}

function renderElement(element: CanvasElement, lookup: ElementLookup, fontFamily: string): string {
  if (isConnectorElement(element)) return renderConnector(element, lookup);
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const transform =
    element.rotation !== 0 ? ` transform="rotate(${num(element.rotation)} ${num(cx)} ${num(cy)})"` : "";
  const style = element.style;
  const paint = strokeAttributes(style);

  switch (element.type) {
    case "rectangle":
      return `<rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" ${paint}${transform}/>`;
    case "ellipse":
      return `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(element.width / 2)}" ry="${num(element.height / 2)}" ${paint}${transform}/>`;
    case "diamond": {
      const points = [
        `${num(cx)},${num(element.y)}`,
        `${num(element.x + element.width)},${num(cy)}`,
        `${num(cx)},${num(element.y + element.height)}`,
        `${num(element.x)},${num(cy)}`,
      ].join(" ");
      return `<polygon points="${points}" ${paint}${transform}/>`;
    }
    case "text": {
      const lines = wrapText(element.text, style.fontSize, element.width - TEXT_PADDING * 2);
      return `<g${transform}>${textLines(lines, element.x + TEXT_PADDING, element.y + TEXT_PADDING, element.text.length === 0 ? "#94A3B8" : style.textColor, style.fontSize, fontFamily, element.text.length === 0 ? "Type something…" : null)}</g>`;
    }
    case "sticky": {
      const innerWidth = Math.max(1, element.width - STICKY_PADDING * 2);
      const lines = wrapText(element.text, style.fontSize, innerWidth);
      const rect = `<rect x="${num(element.x)}" y="${num(element.y)}" width="${num(element.width)}" height="${num(element.height)}" rx="6" ry="6" ${paint}/>`;
      const text = textLines(
        lines,
        element.x + STICKY_PADDING,
        element.y + STICKY_PADDING,
        style.textColor,
        style.fontSize,
        fontFamily,
        element.text.length === 0 ? "Type something…" : null,
        element.text.length === 0 ? "#94A3B8" : undefined,
      );
      return `<g${transform}>${rect}${text}</g>`;
    }
    case "freehand": {
      const commands: string[] = [];
      for (let i = 0; i < element.points.length; i += 2) {
        const px = element.x + (element.points[i] ?? 0);
        const py = element.y + (element.points[i + 1] ?? 0);
        commands.push(`${i === 0 ? "M" : "L"}${num(px)} ${num(py)}`);
      }
      return `<path d="${commands.join(" ")}" fill="none" ${strokeOnly(style)} stroke-linecap="round" stroke-linejoin="round"${transform}/>`;
    }
  }
}

function renderConnector(element: ConnectorElement, lookup: ElementLookup): string {
  const { start, end } = resolveConnectorPoints(element, lookup);
  const style = element.style;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const head = 10 + style.strokeWidth * 2;
  const startOffset = element.startArrow ? head * 0.8 : 0;
  const endOffset = element.endArrow ? head * 0.8 : 0;
  const x1 = start.x + ux * startOffset;
  const y1 = start.y + uy * startOffset;
  const x2 = end.x - ux * endOffset;
  const y2 = end.y - uy * endOffset;
  const parts = [
    `<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" ${strokeOnly(style)} stroke-linecap="round"/>`,
  ];
  const color = style.stroke === "transparent" ? "#1F2937" : style.stroke;
  if (element.endArrow) parts.push(arrowHead(end, ux, uy, head, color));
  if (element.startArrow) parts.push(arrowHead(start, -ux, -uy, head, color));
  return `<g opacity="${num(style.opacity)}">${parts.join("")}</g>`;
}

function arrowHead(tip: { x: number; y: number }, ux: number, uy: number, size: number, color: string): string {
  const baseX = tip.x - ux * size;
  const baseY = tip.y - uy * size;
  const px = -uy * size * 0.45;
  const py = ux * size * 0.45;
  return `<polygon points="${num(tip.x)},${num(tip.y)} ${num(baseX + px)},${num(baseY + py)} ${num(baseX - px)},${num(baseY - py)}" fill="${escapeAttr(color)}"/>`;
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
): string {
  const lineHeight = fontSize * TEXT_LINE_HEIGHT;
  const visible = placeholder ? [placeholder] : lines;
  const fill = placeholder ? (placeholderColor ?? color) : color;
  const tspans = visible
    .map((line, index) => {
      const baseline = y + fontSize * 0.95 + index * lineHeight;
      return `<tspan x="${num(x)}" y="${num(baseline)}">${escapeXml(line.length > 0 ? line : " ")}</tspan>`;
    })
    .join("");
  return `<text font-family="${escapeAttr(fontFamily)}" font-size="${num(fontSize)}" fill="${escapeAttr(fill)}" xml:space="preserve">${tspans}</text>`;
}

function strokeAttributes(style: ElementStyle): string {
  const dash = dashArray(style);
  return [
    `fill="${style.fill === "transparent" ? "none" : escapeAttr(style.fill)}"`,
    `stroke="${style.stroke === "transparent" ? "none" : escapeAttr(style.stroke)}"`,
    `stroke-width="${num(style.strokeWidth)}"`,
    dash ? `stroke-dasharray="${dash}"` : "",
    style.strokeStyle === "dotted" ? `stroke-linecap="round"` : "",
    `opacity="${num(style.opacity)}"`,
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
