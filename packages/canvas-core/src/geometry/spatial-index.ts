import type { Point } from "./math";
import type { Rect } from "./rect";

const MAX_CHILDREN = 9;
const MIN_CHILDREN = 4;

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface SpatialEntry extends Box {
  id: string;
}

interface SpatialNode extends Box {
  leaf: boolean;
  height: number;
  children: Array<SpatialNode | SpatialEntry>;
}

function boxFromRect(rect: Rect): Box {
  return {
    minX: rect.x,
    minY: rect.y,
    maxX: rect.x + rect.width,
    maxY: rect.y + rect.height,
  };
}

function boxesEqual(a: Box, b: Box): boolean {
  return a.minX === b.minX && a.minY === b.minY && a.maxX === b.maxX && a.maxY === b.maxY;
}

function extendBox(box: Box, other: Box): void {
  if (other.minX < box.minX) box.minX = other.minX;
  if (other.minY < box.minY) box.minY = other.minY;
  if (other.maxX > box.maxX) box.maxX = other.maxX;
  if (other.maxY > box.maxY) box.maxY = other.maxY;
}

function intersects(a: Box, b: Box): boolean {
  return !(a.maxX < b.minX || a.maxY < b.minY || a.minX > b.maxX || a.minY > b.maxY);
}

function containsBox(outer: Box, inner: Box): boolean {
  return (
    inner.minX >= outer.minX &&
    inner.minY >= outer.minY &&
    inner.maxX <= outer.maxX &&
    inner.maxY <= outer.maxY
  );
}

function boxArea(box: Box): number {
  return Math.max(0, box.maxX - box.minX) * Math.max(0, box.maxY - box.minY);
}

function enlargedArea(a: Box, b: Box): number {
  const minX = Math.min(a.minX, b.minX);
  const minY = Math.min(a.minY, b.minY);
  const maxX = Math.max(a.maxX, b.maxX);
  const maxY = Math.max(a.maxY, b.maxY);
  return (maxX - minX) * (maxY - minY);
}

function recalcBox(node: SpatialNode): void {
  if (node.children.length === 0) {
    node.minX = 0;
    node.minY = 0;
    node.maxX = 0;
    node.maxY = 0;
    return;
  }
  const first = node.children[0] as Box;
  node.minX = first.minX;
  node.minY = first.minY;
  node.maxX = first.maxX;
  node.maxY = first.maxY;
  for (let index = 1; index < node.children.length; index += 1) {
    extendBox(node, node.children[index] as Box);
  }
}

function createNode(children: Array<SpatialNode | SpatialEntry>, leaf: boolean, height: number): SpatialNode {
  const node: SpatialNode = {
    leaf,
    height,
    children,
    minX: 0,
    minY: 0,
    maxX: 0,
    maxY: 0,
  };
  recalcBox(node);
  return node;
}

/**
 * Dynamic R-tree spatial index keyed by string ids (element ids). Entries are
 * axis-aligned world-space bounding boxes. Used for viewport culling, marquee
 * selection and point hit testing on large boards.
 */
export class SpatialIndex {
  private root: SpatialNode | null = null;
  private readonly entries = new Map<string, SpatialEntry>();

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.root = null;
    this.entries.clear();
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  getRect(id: string): Rect | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    return {
      x: entry.minX,
      y: entry.minY,
      width: entry.maxX - entry.minX,
      height: entry.maxY - entry.minY,
    };
  }

  insert(id: string, rect: Rect): void {
    if (this.entries.has(id)) this.remove(id);
    const entry: SpatialEntry = { id, ...boxFromRect(rect) };
    this.entries.set(id, entry);
    this.insertEntry(entry);
  }

  private insertEntry(entry: SpatialEntry): void {
    if (!this.root) {
      this.root = createNode([entry], true, 1);
      return;
    }
    const split = this.insertInto(this.root, entry);
    if (split) {
      this.root = createNode([this.root, split], false, this.root.height + 1);
    }
  }

  update(id: string, rect: Rect): void {
    const existing = this.entries.get(id);
    if (!existing) {
      this.insert(id, rect);
      return;
    }
    const box = boxFromRect(rect);
    if (boxesEqual(existing, box)) return;
    this.remove(id);
    this.insert(id, rect);
  }

  remove(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry || !this.root) return false;
    this.entries.delete(id);
    const orphans: SpatialEntry[] = [];
    const nextRoot = this.removeFrom(this.root, entry, orphans);
    this.root = nextRoot;
    if (this.root && !this.root.leaf && this.root.children.length === 1) {
      this.root = this.root.children[0] as SpatialNode;
    }
    for (const orphan of orphans) {
      // Orphans remain in `entries`; just re-attach them to the tree.
      this.insertEntry(orphan);
    }
    return true;
  }

  /** Returns ids whose bounding boxes intersect `rect` (unordered). */
  search(rect: Rect): string[] {
    if (!this.root) return [];
    const query = boxFromRect(rect);
    const result: string[] = [];
    const stack: SpatialNode[] = [this.root];
    while (stack.length > 0) {
      const node = stack.pop() as SpatialNode;
      if (!intersects(node, query)) continue;
      if (node.leaf) {
        for (const child of node.children as SpatialEntry[]) {
          if (intersects(child, query)) result.push(child.id);
        }
      } else {
        for (const child of node.children as SpatialNode[]) {
          if (intersects(child, query)) stack.push(child);
        }
      }
    }
    return result;
  }

  queryPoint(point: Point, padding = 0): string[] {
    return this.search({
      x: point.x - padding,
      y: point.y - padding,
      width: padding * 2,
      height: padding * 2,
    });
  }

  private insertInto(node: SpatialNode, entry: SpatialEntry): SpatialNode | null {
    if (node.leaf) {
      node.children.push(entry);
      extendBox(node, entry);
      if (node.children.length <= MAX_CHILDREN) return null;
      return this.split(node);
    }
    const child = this.chooseSubtree(node, entry);
    const split = this.insertInto(child, entry);
    if (split) {
      node.children.push(split);
    }
    extendBox(node, entry);
    if (node.children.length > MAX_CHILDREN) return this.split(node);
    return null;
  }

  private chooseSubtree(node: SpatialNode, entry: Box): SpatialNode {
    let current = node;
    while (!current.leaf) {
      let bestChild: SpatialNode | null = null;
      let bestEnlargement = Number.POSITIVE_INFINITY;
      let bestArea = Number.POSITIVE_INFINITY;
      for (const child of current.children as SpatialNode[]) {
        const enlargement = enlargedArea(child, entry) - boxArea(child);
        const area = boxArea(child);
        if (
          enlargement < bestEnlargement - 1e-9 ||
          (Math.abs(enlargement - bestEnlargement) <= 1e-9 && area < bestArea)
        ) {
          bestChild = child;
          bestEnlargement = enlargement;
          bestArea = area;
        }
      }
      if (!bestChild) break;
      current = bestChild;
    }
    return current;
  }

  private split(node: SpatialNode): SpatialNode {
    const children = node.children as Array<SpatialNode | SpatialEntry>;
    let minCenterX = Number.POSITIVE_INFINITY;
    let maxCenterX = Number.NEGATIVE_INFINITY;
    let minCenterY = Number.POSITIVE_INFINITY;
    let maxCenterY = Number.NEGATIVE_INFINITY;
    for (const child of children) {
      const cx = (child.minX + child.maxX) / 2;
      const cy = (child.minY + child.maxY) / 2;
      if (cx < minCenterX) minCenterX = cx;
      if (cx > maxCenterX) maxCenterX = cx;
      if (cy < minCenterY) minCenterY = cy;
      if (cy > maxCenterY) maxCenterY = cy;
    }
    const sortByX = maxCenterX - minCenterX >= maxCenterY - minCenterY;
    children.sort((a, b) => {
      const aCenter = sortByX ? (a.minX + a.maxX) / 2 : (a.minY + a.maxY) / 2;
      const bCenter = sortByX ? (b.minX + b.maxX) / 2 : (b.minY + b.maxY) / 2;
      return aCenter - bCenter || a.minX - b.minX || a.minY - b.minY;
    });
    const mid = Math.ceil(children.length / 2);
    node.children = children.slice(0, mid);
    recalcBox(node);
    return createNode(children.slice(mid), node.leaf, node.height);
  }

  private removeFrom(
    node: SpatialNode,
    entry: SpatialEntry,
    orphans: SpatialEntry[],
  ): SpatialNode | null {
    if (node.leaf) {
      const index = node.children.indexOf(entry);
      if (index < 0) return node;
      node.children.splice(index, 1);
      if (node.children.length === 0) return null;
      recalcBox(node);
      return node;
    }
    const updatedChildren: Array<SpatialNode | SpatialEntry> = [];
    for (const child of node.children as SpatialNode[]) {
      if (!containsBox(child, entry)) {
        updatedChildren.push(child);
        continue;
      }
      const next = this.removeFrom(child, entry, orphans);
      if (next) updatedChildren.push(next);
    }
    node.children = updatedChildren;
    if (node.children.length === 0) return null;
    if (node.children.length < MIN_CHILDREN && node.height > 1) {
      const collect = (subtree: SpatialNode) => {
        if (subtree.leaf) {
          for (const item of subtree.children as SpatialEntry[]) orphans.push(item);
        } else {
          for (const nested of subtree.children as SpatialNode[]) collect(nested);
        }
      };
      collect(node);
      return null;
    }
    recalcBox(node);
    return node;
  }
}

/** Builds a spatial index from element bounds in one pass. */
export function buildSpatialIndex(
  entries: Iterable<{ id: string; rect: Rect }>,
): SpatialIndex {
  const index = new SpatialIndex();
  for (const entry of entries) index.insert(entry.id, entry.rect);
  return index;
}
