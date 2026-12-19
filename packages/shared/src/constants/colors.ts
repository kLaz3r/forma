/**
 * High-contrast palette used for live cursors and presence avatars. Every
 * colour meets WCAG AA (4.5:1) against white labels/initials.
 */
export const PRESENCE_COLORS = [
  "#E11D48", // rose
  "#C2410C", // orange
  "#A16207", // amber
  "#15803D", // green
  "#0F766E", // teal
  "#2563EB", // blue
  "#7C3AED", // violet
  "#BE185D", // pink
] as const;

/** Deterministically picks a presence colour for a user id / email. */
export function presenceColorFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % PRESENCE_COLORS.length;
  return PRESENCE_COLORS[index] ?? PRESENCE_COLORS[0];
}

/** Initials shown in avatars, e.g. "Ada Lovelace" -> "AL". */
export function initialsFor(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) return "?";
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1] ?? "" : "";
  const initials = `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  return initials.length > 0 ? initials : "?";
}
