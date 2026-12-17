"use client";

import { safeParseElement, type CanvasElement } from "@forma/canvas-core";
import type {
  ReusableComponentDto,
  SaveComponentInput,
  UpdateComponentInput,
} from "@forma/shared";
import { apiFetch } from "@/lib/api-client";

export const COMPONENT_DRAG_TYPE = "application/x-forma-component";
export const COMPONENTS_CHANGED_EVENT = "forma:components-changed";

export interface CanvasComponent {
  id: string;
  name: string;
  description: string | null;
  width: number;
  height: number;
  elementCount: number;
  elements: CanvasElement[];
  createdAt: string;
  updatedAt: string;
}

const componentCache = new Map<string, CanvasComponent>();

export function parseComponentDto(dto: ReusableComponentDto): CanvasComponent | null {
  const elements: CanvasElement[] = [];
  for (const raw of dto.elements) {
    const result = safeParseElement(raw);
    if (result.success) elements.push(result.data);
  }
  if (elements.length === 0) return null;
  return {
    id: dto.id,
    name: dto.name,
    description: dto.description,
    width: Math.max(1, dto.width),
    height: Math.max(1, dto.height),
    elementCount: elements.length,
    elements,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

export function cacheComponents(components: readonly CanvasComponent[]): void {
  componentCache.clear();
  for (const component of components) componentCache.set(component.id, component);
}

export function getCachedComponent(id: string): CanvasComponent | null {
  return componentCache.get(id) ?? null;
}

export function notifyComponentsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(COMPONENTS_CHANGED_EVENT));
  }
}

export async function fetchComponents(): Promise<CanvasComponent[]> {
  const response = await apiFetch<{ data: ReusableComponentDto[] }>("/api/components");
  const parsed = response.data
    .map(parseComponentDto)
    .filter((component): component is CanvasComponent => component !== null);
  cacheComponents(parsed);
  return parsed;
}

export async function createComponent(input: SaveComponentInput): Promise<CanvasComponent> {
  const response = await apiFetch<{ data: ReusableComponentDto }>("/api/components", {
    method: "POST",
    json: input,
  });
  const component = parseComponentDto(response.data);
  if (!component) throw new Error("The saved component could not be read.");
  componentCache.set(component.id, component);
  return component;
}

export async function updateComponent(
  id: string,
  input: UpdateComponentInput,
): Promise<CanvasComponent> {
  const response = await apiFetch<{ data: ReusableComponentDto }>(`/api/components/${id}`, {
    method: "PATCH",
    json: input,
  });
  const component = parseComponentDto(response.data);
  if (!component) throw new Error("The updated component could not be read.");
  componentCache.set(component.id, component);
  return component;
}

export async function deleteComponent(id: string): Promise<void> {
  await apiFetch<{ data: { id: string } }>(`/api/components/${id}`, { method: "DELETE" });
  componentCache.delete(id);
}
