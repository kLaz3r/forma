import { generateKeyBetween } from "fractional-indexing";

/**
 * Fractional z-order keys. Keys are lexicographically ordered base-62 strings
 * generated between neighbours, which avoids a contended shared array.
 */
export function compareZ(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function zBetween(a: string | null, b: string | null): string {
  return generateKeyBetween(a, b);
}

/** Returns `count` keys strictly after `last`. */
export function zKeysAfter(last: string | null, count: number): string[] {
  const keys: string[] = [];
  let previous = last;
  for (let i = 0; i < count; i += 1) {
    const next = generateKeyBetween(previous, null);
    keys.push(next);
    previous = next;
  }
  return keys;
}

/** Returns `count` keys strictly before `first`. */
export function zKeysBefore(first: string | null, count: number): string[] {
  const keys: string[] = [];
  let next = first;
  for (let i = 0; i < count; i += 1) {
    const key = generateKeyBetween(null, next);
    keys.push(key);
    next = key;
  }
  return keys;
}

export function compareByZ(
  a: { id: string; z: string },
  b: { id: string; z: string },
): number {
  const byZ = compareZ(a.z, b.z);
  if (byZ !== 0) return byZ;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Frames render behind their contents; everything else follows z-order. */
export function sortForRender<
  T extends { id: string; z: string; type: string },
>(elements: readonly T[]): T[] {
  return [...elements].sort((a, b) => {
    const aFrame = a.type === "frame" ? 0 : 1;
    const bFrame = b.type === "frame" ? 0 : 1;
    if (aFrame !== bFrame) return aFrame - bFrame;
    return compareByZ(a, b);
  });
}
