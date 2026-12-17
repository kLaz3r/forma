import type * as Y from "yjs";
import { roundTo } from "../geometry/math";
import { getElementBounds } from "../objects/bounds";
import type { BoxElement, CanvasElement } from "../objects/types";
import { materializeElements, moveElements, type ElementMove } from "./commands";
import { LOCAL_ORIGIN } from "./origin";

export type AlignAction = "left" | "center-x" | "right" | "top" | "middle-y" | "bottom";
export type DistributeAxis = "horizontal" | "vertical";

interface BoxInfo {
  element: BoxElement;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

function boxInfo(element: BoxElement): BoxInfo {
  const bounds = getElementBounds(element);
  return {
    element,
    minX: bounds.x,
    minY: bounds.y,
    maxX: bounds.x + bounds.width,
    maxY: bounds.y + bounds.height,
    width: bounds.width,
    height: bounds.height,
  };
}

function selectedBoxes(elements: readonly CanvasElement[], ids: readonly string[]): BoxInfo[] {
  const selected = new Set(ids);
  const result: BoxInfo[] = [];
  for (const element of elements) {
    if (!selected.has(element.id) || element.type === "connector") continue;
    if (element.locked || element.hidden) continue;
    result.push(boxInfo(element));
  }
  return result;
}

/** Computes the moves needed to align the selected elements to their shared bounds. */
export function computeAlignMoves(
  elements: readonly CanvasElement[],
  ids: readonly string[],
  action: AlignAction,
): ElementMove[] {
  const boxes = selectedBoxes(elements, ids);
  if (boxes.length < 2) return [];
  const minX = Math.min(...boxes.map((box) => box.minX));
  const minY = Math.min(...boxes.map((box) => box.minY));
  const maxX = Math.max(...boxes.map((box) => box.maxX));
  const maxY = Math.max(...boxes.map((box) => box.maxY));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const moves: ElementMove[] = [];
  for (const box of boxes) {
    let dx = 0;
    let dy = 0;
    switch (action) {
      case "left":
        dx = minX - box.minX;
        break;
      case "center-x":
        dx = centerX - (box.minX + box.width / 2);
        break;
      case "right":
        dx = maxX - box.maxX;
        break;
      case "top":
        dy = minY - box.minY;
        break;
      case "middle-y":
        dy = centerY - (box.minY + box.height / 2);
        break;
      case "bottom":
        dy = maxY - box.maxY;
        break;
    }
    if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
      moves.push({
        id: box.element.id,
        x: roundTo(box.element.x + dx, 2),
        y: roundTo(box.element.y + dy, 2),
      });
    }
  }
  return moves;
}

/** Computes moves that evenly space three or more selected elements between the outer ones. */
export function computeDistributeMoves(
  elements: readonly CanvasElement[],
  ids: readonly string[],
  axis: DistributeAxis,
): ElementMove[] {
  const boxes = selectedBoxes(elements, ids);
  if (boxes.length < 3) return [];
  const horizontal = axis === "horizontal";
  const sorted = [...boxes].sort((a, b) =>
    horizontal ? a.minX - b.minX || a.element.id.localeCompare(b.element.id) : a.minY - b.minY || a.element.id.localeCompare(b.element.id),
  );
  const first = sorted[0] as BoxInfo;
  const last = sorted[sorted.length - 1] as BoxInfo;
  const spanStart = horizontal ? first.minX : first.minY;
  const spanEnd = horizontal ? last.maxX : last.maxY;
  const occupied = sorted.reduce((sum, box) => sum + (horizontal ? box.width : box.height), 0);
  const gap = (spanEnd - spanStart - occupied) / (sorted.length - 1);

  let cursor = (horizontal ? first.maxX : first.maxY) + gap;
  const moves: ElementMove[] = [];
  for (let index = 1; index < sorted.length - 1; index += 1) {
    const box = sorted[index] as BoxInfo;
    const start = horizontal ? box.minX : box.minY;
    const delta = cursor - start;
    if (Math.abs(delta) > 1e-6) {
      moves.push({
        id: box.element.id,
        x: roundTo(box.element.x + (horizontal ? delta : 0), 2),
        y: roundTo(box.element.y + (horizontal ? 0 : delta), 2),
      });
    }
    cursor += (horizontal ? box.width : box.height) + gap;
  }
  return moves;
}

/** Aligns selected elements in one local transaction. Returns true when anything moved. */
export function alignElements(
  doc: Y.Doc,
  ids: readonly string[],
  action: AlignAction,
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const elements = materializeElements(doc);
  const moves = computeAlignMoves(elements, ids, action);
  if (moves.length === 0) return false;
  moveElements(doc, moves, origin);
  return true;
}

/** Distributes selected elements along one axis in a single local transaction. */
export function distributeElements(
  doc: Y.Doc,
  ids: readonly string[],
  axis: DistributeAxis,
  origin: unknown = LOCAL_ORIGIN,
): boolean {
  const elements = materializeElements(doc);
  const moves = computeDistributeMoves(elements, ids, axis);
  if (moves.length === 0) return false;
  moveElements(doc, moves, origin);
  return true;
}
