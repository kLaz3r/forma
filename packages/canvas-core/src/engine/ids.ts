/** Generates a short, URL-safe element id (16 base-36 characters). */
export function createElementId(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let id = "";
  for (const byte of bytes) {
    id += byte.toString(36).padStart(2, "0");
  }
  return id;
}
