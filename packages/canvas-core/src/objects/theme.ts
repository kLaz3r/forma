export type CanvasThemeName = "light" | "dark";

export interface CanvasPalette {
  background: string;
  gridDot: string;
  selection: string;
  selectionSoft: string;
  anchorFill: string;
  anchorStroke: string;
  guide: string;
  spacingGuide: string;
  cropMask: string;
  cropAccent: string;
  cropGrid: string;
  handleFill: string;
  draftFill: string;
  draftStroke: string;
  draftSelection: string;
  placeholder: string;
  frameStroke: string;
  frameLabel: string;
  skeletonFill: string;
  skeletonStroke: string;
  skeletonText: string;
  labelFill: string;
  labelStroke: string;
  labelText: string;
  stickyFallbackFill: string;
  connectorFallbackStroke: string;
  shadowColor: string;
  exportBackground: string;
  minimapStroke: string;
  minimapFallback: string;
  minimapViewportFill: string;
  minimapViewportStroke: string;
  remoteSelectionText: string;
  cursorStroke: string;
}

const LIGHT_PALETTE: CanvasPalette = {
  background: "#F3F4F6",
  gridDot: "#D4D4D8",
  selection: "#4F46E5",
  selectionSoft: "#6366F1",
  anchorFill: "#FFFFFF",
  anchorStroke: "#4F46E5",
  guide: "#EC4899",
  spacingGuide: "#DB2777",
  cropMask: "#0F172A",
  cropAccent: "#4F46E5",
  cropGrid: "#FFFFFF",
  handleFill: "#FFFFFF",
  draftFill: "#EEF2FF",
  draftStroke: "#4F46E5",
  draftSelection: "#6366F1",
  placeholder: "#94A3B8",
  frameStroke: "#94A3B8",
  frameLabel: "#64748B",
  skeletonFill: "#F1F5F9",
  skeletonStroke: "#CBD5E1",
  skeletonText: "#64748B",
  labelFill: "#FFFFFF",
  labelStroke: "#CBD5E1",
  labelText: "#1F2937",
  stickyFallbackFill: "#FEF3C7",
  connectorFallbackStroke: "#1F2937",
  shadowColor: "#0F172A",
  exportBackground: "#FFFFFF",
  minimapStroke: "#64748B",
  minimapFallback: "#94A3B8",
  minimapViewportFill: "rgba(79,70,229,0.08)",
  minimapViewportStroke: "#4F46E5",
  remoteSelectionText: "#FFFFFF",
  cursorStroke: "#FFFFFF",
};

const DARK_PALETTE: CanvasPalette = {
  background: "#0F172A",
  gridDot: "#334155",
  selection: "#818CF8",
  selectionSoft: "#A5B4FC",
  anchorFill: "#0F172A",
  anchorStroke: "#818CF8",
  guide: "#F472B6",
  spacingGuide: "#FB7185",
  cropMask: "#020617",
  cropAccent: "#818CF8",
  cropGrid: "#E2E8F0",
  handleFill: "#0F172A",
  draftFill: "#1E1B4B",
  draftStroke: "#818CF8",
  draftSelection: "#818CF8",
  placeholder: "#94A3B8",
  frameStroke: "#64748B",
  frameLabel: "#94A3B8",
  skeletonFill: "#1E293B",
  skeletonStroke: "#334155",
  skeletonText: "#94A3B8",
  labelFill: "#1E293B",
  labelStroke: "#334155",
  labelText: "#F1F5F9",
  stickyFallbackFill: "#3B3216",
  connectorFallbackStroke: "#E2E8F0",
  shadowColor: "#000000",
  exportBackground: "#0F172A",
  minimapStroke: "#64748B",
  minimapFallback: "#64748B",
  minimapViewportFill: "rgba(129,140,248,0.12)",
  minimapViewportStroke: "#818CF8",
  remoteSelectionText: "#FFFFFF",
  cursorStroke: "#FFFFFF",
};

export function getCanvasPalette(theme: CanvasThemeName = "light"): CanvasPalette {
  return theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
}

/**
 * Dark-mode remapping for the neutral and pastel colours used by the default
 * palette and templates. Accent hues stay recognisable while neutrals invert
 * so stored light-theme colours remain readable on the dark canvas.
 */
const DARK_COLOR_MAP: Record<string, string> = {
  "#FFFFFF": "#1E293B",
  "#FAFAF9": "#1E293B",
  "#F8FAFC": "#1E293B",
  "#F4F4F5": "#202938",
  "#F3F4F6": "#1E293B",
  "#F1F5F9": "#1E293B",
  "#E4E4E7": "#475569",
  "#E0E7FF": "#1E1B4B",
  "#DBEAFE": "#172B45",
  "#DCFCE7": "#16301F",
  "#D4D4D8": "#64748B",
  "#CCFBF1": "#123330",
  "#CBD5E1": "#334155",
  "#FEE2E2": "#3B1D22",
  "#FFEDD5": "#3B2A1A",
  "#FEF3C7": "#3B3216",
  "#FEF9C3": "#3B3714",
  "#EDE9FE": "#2A2147",
  "#FCE7F3": "#3A1D33",
  "#F0FDF4": "#14291C",
  "#EFF6FF": "#17243B",
  "#FFFBEB": "#332B16",
  "#000000": "#FFFFFF",
  "#0F172A": "#E2E8F0",
  "#111827": "#F8FAFC",
  "#18181B": "#F4F4F5",
  "#1F2937": "#E2E8F0",
  "#27272A": "#E4E4E7",
  "#334155": "#CBD5E1",
  "#422006": "#FDE68A",
  "#475569": "#CBD5E1",
  "#64748B": "#94A3B8",
  "#94A3B8": "#CBD5E1",
  "#DC2626": "#F87171",
  "#EA580C": "#FB923C",
  "#D97706": "#FBBF24",
  "#F59E0B": "#FBBF24",
  "#16A34A": "#4ADE80",
  "#0D9488": "#2DD4BF",
  "#2563EB": "#60A5FA",
  "#7C3AED": "#A78BFA",
  "#DB2777": "#F472B6",
  "#4F46E5": "#818CF8",
  "#4338CA": "#A5B4FC",
};

/** Adapts a stored light-theme colour for display in the given canvas theme. */
export function mapCanvasColor(color: string, theme: CanvasThemeName = "light"): string {
  if (theme === "light" || !color || color === "transparent") return color;
  return DARK_COLOR_MAP[color.toUpperCase()] ?? color;
}
