import { isConnectorElement, type CanvasElement, type ConnectorEndpoint } from "../objects/types";

/** Deep-clones the selected elements for an in-memory clipboard. */
export function copyElements(
  elements: readonly CanvasElement[],
  ids: readonly string[],
): CanvasElement[] {
  const selected = new Set(ids);
  return elements.filter((element) => selected.has(element.id)).map(cloneElement);
}

export function cloneElement(element: CanvasElement): CanvasElement {
  return structuredClone(element);
}

export interface PasteOptions {
  /** World-space offset applied to pasted elements and free endpoints. */
  offset: number;
  /** Produces a fresh id for each clipboard element. */
  newId: (oldId: string) => string;
  /** Z-order keys for the pasted elements (same length, back to front). */
  zKeys: readonly string[];
}

/**
 * Re-creates clipboard elements with fresh ids, offset positions and new
 * z-order keys. Connectors between copied elements are rewired to the copies;
 * connectors pointing outside the copied set keep pointing at the original
 * targets.
 */
export function preparePaste(
  clipboard: readonly CanvasElement[],
  options: PasteOptions,
): CanvasElement[] {
  const idMap = new Map<string, string>();
  for (const element of clipboard) idMap.set(element.id, options.newId(element.id));
  const groupIdMap = new Map<string, string>();
  const remapGroupId = (groupId: string): string => {
    const existing = groupIdMap.get(groupId);
    if (existing) return existing;
    const mapped = options.newId(`group:${groupId}`);
    groupIdMap.set(groupId, mapped);
    return mapped;
  };

  const remapEndpoint = (endpoint: ConnectorEndpoint): ConnectorEndpoint => {
    if (endpoint.elementId) {
      const mappedId = idMap.get(endpoint.elementId);
      if (mappedId) {
        return { elementId: mappedId, x: endpoint.x + options.offset, y: endpoint.y + options.offset };
      }
      return { elementId: endpoint.elementId, x: endpoint.x, y: endpoint.y };
    }
    return {
      elementId: null,
      x: endpoint.x + options.offset,
      y: endpoint.y + options.offset,
    };
  };

  return clipboard.map((element, index) => {
    const id = idMap.get(element.id) as string;
    const z = options.zKeys[index];
    if (!z) throw new Error("preparePaste requires one z key per element.");
    const style = { ...element.style };
    const groupId = element.groupId ? remapGroupId(element.groupId) : undefined;
    const mappedFrameId = element.frameId ? idMap.get(element.frameId) : undefined;
    const mappedContainerId =
      element.type === "text" && element.containerId
        ? idMap.get(element.containerId)
        : undefined;
    const next = {
      ...element,
      id,
      z,
      style,
      ...(groupId ? { groupId } : {}),
      ...(mappedFrameId ? { frameId: mappedFrameId } : {}),
      ...(mappedContainerId ? { containerId: mappedContainerId } : {}),
    };
    if (!mappedFrameId) delete next.frameId;
    if (!mappedContainerId && "containerId" in next) delete next.containerId;
    if (isConnectorElement(element)) {
      return {
        ...next,
        start: remapEndpoint(element.start),
        end: remapEndpoint(element.end),
      };
    }
    return {
      ...next,
      x: element.x + options.offset,
      y: element.y + options.offset,
    };
  });
}
