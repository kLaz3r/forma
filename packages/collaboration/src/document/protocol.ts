import * as Y from "yjs";
import { isPersistedMessage, type PersistedMessage } from "@forma/shared";

/** Encoded state of an empty Yjs document, used to seed new board rows. */
export function createEmptyDocumentState(): Uint8Array {
  return Y.encodeStateAsUpdate(new Y.Doc());
}

export function encodeDocumentState(doc: Y.Doc): Uint8Array {
  return Y.encodeStateAsUpdate(doc);
}

/** Applies a persisted state/update onto a document with the given origin. */
export function applyDocumentState(doc: Y.Doc, state: Uint8Array, origin: unknown): void {
  Y.applyUpdate(doc, state, origin);
}

/**
 * Server -> client stateless notification that a document version has been
 * durably written. Stateless messages never enter the shared document.
 */
export function encodePersistedMessage(version: number, at: number = Date.now()): string {
  const message: PersistedMessage = { type: "persisted", version, at };
  return JSON.stringify(message);
}

export function decodePersistedMessage(payload: string): PersistedMessage | null {
  try {
    const parsed: unknown = JSON.parse(payload);
    return isPersistedMessage(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
