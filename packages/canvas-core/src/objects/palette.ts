import type { StrokeStyle } from "./types";

/** Fill swatches offered in the contextual toolbar. */
export const FILL_PALETTE = [
  "#FFFFFF",
  "#F1F5F9",
  "#FEE2E2",
  "#FFEDD5",
  "#FEF3C7",
  "#FEF9C3",
  "#DCFCE7",
  "#CCFBF1",
  "#DBEAFE",
  "#E0E7FF",
  "#EDE9FE",
  "#FCE7F3",
  "transparent",
] as const;

/** Stroke / pen swatches. */
export const STROKE_PALETTE = [
  "#1F2937",
  "#64748B",
  "#DC2626",
  "#EA580C",
  "#D97706",
  "#16A34A",
  "#0D9488",
  "#2563EB",
  "#7C3AED",
  "#DB2777",
] as const;

/** Text swatches. */
export const TEXT_PALETTE = [
  "#111827",
  "#475569",
  "#DC2626",
  "#EA580C",
  "#D97706",
  "#16A34A",
  "#0D9488",
  "#2563EB",
  "#7C3AED",
  "#DB2777",
] as const;

export const OPACITY_OPTIONS = [1, 0.75, 0.5, 0.25] as const;
export const STROKE_WIDTHS = [1, 2, 4, 8] as const;
export const STROKE_STYLES: readonly StrokeStyle[] = ["solid", "dashed", "dotted"];
export const FONT_SIZES = [12, 16, 20, 24, 32, 48] as const;
