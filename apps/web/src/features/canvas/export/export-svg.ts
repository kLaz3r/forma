import {
  getCanvasPalette,
  serializeSvg,
  type CanvasElement,
  type CanvasThemeName,
} from "@forma/canvas-core";
import { slugify } from "@/lib/utils";
import { assetUrl } from "../lib/asset-image";
import { downloadBlob } from "./download";

export interface SvgExportResult {
  svg: string;
  elementCount: number;
}

async function assetToDataUrl(assetId: string): Promise<string | null> {
  try {
    const response = await fetch(assetUrl(assetId));
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Serialises board contents to a standalone SVG file and downloads it. */
export async function exportBoardToSvg(
  elements: readonly CanvasElement[],
  title: string,
  theme: CanvasThemeName = "light",
  sketch = false,
): Promise<SvgExportResult> {
  const imageIds = [
    ...new Set(
      elements
        .filter((element): element is Extract<CanvasElement, { type: "image" }> => element.type === "image")
        .map((element) => element.assetId),
    ),
  ];
  const images: Record<string, string> = {};
  await Promise.all(
    imageIds.map(async (assetId) => {
      const href = await assetToDataUrl(assetId);
      if (href) images[assetId] = href;
    }),
  );
  const svg = serializeSvg(elements, {
    images,
    theme,
    sketch,
    background: getCanvasPalette(theme).exportBackground,
  });
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  downloadBlob(blob, `${slugify(title)}.svg`);
  return { svg, elementCount: elements.length };
}
