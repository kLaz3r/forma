import { and, desc, eq } from "drizzle-orm";
import { components, type Database } from "@forma/db";
import {
  createLookup,
  getElementsBounds,
  normalizeComponentElements,
  safeParseElement,
  type CanvasElement,
} from "@forma/canvas-core";
import type {
  ReusableComponentDto,
  SaveComponentInput,
  UpdateComponentInput,
} from "@forma/shared";
import { ApiError } from "@/lib/server/api";
import { toIso } from "@/lib/server/dates";

const MAX_COMPONENT_BYTES = 512 * 1024;

function parseStoredElements(raw: unknown[]): CanvasElement[] {
  const parsed: CanvasElement[] = [];
  for (const value of raw) {
    const result = safeParseElement(value);
    if (result.success) parsed.push(result.data);
  }
  return parsed;
}

function toDto(row: typeof components.$inferSelect): ReusableComponentDto {
  const elements = parseStoredElements(row.elements);
  const bounds = getElementsBounds(elements, createLookup(elements));
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    elements: elements as unknown[],
    width: bounds ? Math.max(1, Math.round(bounds.width * 100) / 100) : 1,
    height: bounds ? Math.max(1, Math.round(bounds.height * 100) / 100) : 1,
    elementCount: elements.length,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

export async function listComponents(
  db: Database,
  userId: string,
): Promise<ReusableComponentDto[]> {
  const rows = await db
    .select()
    .from(components)
    .where(eq(components.userId, userId))
    .orderBy(desc(components.updatedAt))
    .limit(200);
  return rows.map(toDto);
}

export async function createComponent(
  db: Database,
  userId: string,
  input: SaveComponentInput,
): Promise<ReusableComponentDto> {
  const parsed: CanvasElement[] = [];
  for (const value of input.elements) {
    const result = safeParseElement(value);
    if (!result.success) {
      throw new ApiError(
        422,
        "VALIDATION_ERROR",
        "The component contains an object that could not be saved.",
      );
    }
    parsed.push(result.data);
  }
  const snapshot = normalizeComponentElements(parsed);
  if (!snapshot) {
    throw new ApiError(422, "VALIDATION_ERROR", "Select at least one object to save.");
  }
  if (Buffer.byteLength(JSON.stringify(snapshot.elements), "utf8") > MAX_COMPONENT_BYTES) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "That component is too large to save.");
  }
  const inserted = await db
    .insert(components)
    .values({
      userId,
      name: input.name,
      description: input.description ? input.description : null,
      elements: snapshot.elements as unknown[],
    })
    .returning();
  const row = inserted[0];
  if (!row) throw new ApiError(500, "INTERNAL_ERROR", "Could not save the component.");
  return toDto(row);
}

export async function updateComponent(
  db: Database,
  userId: string,
  componentId: string,
  input: UpdateComponentInput,
): Promise<ReusableComponentDto> {
  const existing = await db
    .select()
    .from(components)
    .where(and(eq(components.id, componentId), eq(components.userId, userId)))
    .limit(1);
  if (!existing[0]) throw new ApiError(404, "NOT_FOUND", "Component not found.");

  const values: Partial<typeof components.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) values.name = input.name;
  if (input.description !== undefined) {
    values.description = input.description ? input.description : null;
  }
  const updated = await db
    .update(components)
    .set(values)
    .where(and(eq(components.id, componentId), eq(components.userId, userId)))
    .returning();
  const row = updated[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Component not found.");
  return toDto(row);
}

export async function deleteComponent(
  db: Database,
  userId: string,
  componentId: string,
): Promise<void> {
  const deleted = await db
    .delete(components)
    .where(and(eq(components.id, componentId), eq(components.userId, userId)))
    .returning({ id: components.id });
  if (!deleted[0]) throw new ApiError(404, "NOT_FOUND", "Component not found.");
}
