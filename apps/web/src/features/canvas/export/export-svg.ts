import { serializeSvg, type CanvasElement } from "@forma/canvas-core";
import { slugify } from "@/lib/utils";
import { downloadBlob } from "./download";

export interface SvgExportResult {
  svg: string;
  elementCount: number;
}

/** Serialises board contents to a standalone SVG file and downloads it. */
export function exportBoardToSvg(
  elements: readonly CanvasElement[],
  title: string,
): SvgExportResult {
  const svg = serializeSvg(elements);
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  downloadBlob(blob, `${slugify(title)}.svg`);
  return { svg, elementCount: elements.length };
}
