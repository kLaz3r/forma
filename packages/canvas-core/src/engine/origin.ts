/**
 * Transaction origin attached to every local editing command. The undo
 * manager only tracks this origin, so remote or system updates are never
 * reverted by a user's undo.
 *
 * `Symbol.for` keeps the origin identical even if the module is loaded twice.
 */
export const LOCAL_ORIGIN: symbol = Symbol.for("forma.local-origin");

export function isLocalOrigin(origin: unknown): boolean {
  return origin === LOCAL_ORIGIN;
}
