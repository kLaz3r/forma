import type { Connection } from "@hocuspocus/server";
import { resolveBoardAccess, resolveGuestBoardAccess, type Database } from "@forma/db";
import type { ConnectionContext } from "../auth/authenticate";

export interface ConnectionRegistryOptions {
  db: Database;
  intervalMs: number;
  onError?: (error: unknown) => void;
}

/**
 * Tracks authenticated connections and periodically re-validates board access
 * against the database. When a member is removed, a board is deleted, or a
 * role changes, the connection is closed; the client reconnects with a fresh
 * token and is re-authenticated with the current permissions (including
 * read-only mode).
 */
export class ConnectionRegistry {
  private readonly entries = new Map<Connection<ConnectionContext>, { documentName: string }>();
  private readonly db: Database;
  private readonly intervalMs: number;
  private readonly onError: ((error: unknown) => void) | undefined;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: ConnectionRegistryOptions) {
    this.db = options.db;
    this.intervalMs = options.intervalMs;
    this.onError = options.onError;
  }

  add(connection: Connection<ConnectionContext>, documentName: string): void {
    this.entries.set(connection, { documentName });
  }

  remove(socketId: string, documentName: string): void {
    for (const connection of this.entries.keys()) {
      if (connection.socketId === socketId && connection.document.name === documentName) {
        this.entries.delete(connection);
      }
    }
  }

  get size(): number {
    return this.entries.size;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.revalidate();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.entries.clear();
  }

  /** Re-checks every tracked connection. Exposed for tests. */
  async revalidate(): Promise<void> {
    for (const [connection, { documentName }] of [...this.entries]) {
      await this.revalidateConnection(connection, documentName);
    }
  }

  /**
   * Re-checks only the connections of one board. Triggered by database
   * notifications so revocations and role changes disconnect immediately.
   */
  async revalidateBoard(documentName: string): Promise<void> {
    for (const [connection, meta] of [...this.entries]) {
      if (meta.documentName !== documentName) continue;
      await this.revalidateConnection(connection, meta.documentName);
    }
  }

  private async revalidateConnection(
    connection: Connection<ConnectionContext>,
    documentName: string,
  ): Promise<void> {
    const context = connection.context;
    if (!context?.userId) {
      this.close(connection, "forbidden");
      this.entries.delete(connection);
      return;
    }
    try {
      const access = context.guestLinkId
        ? await resolveGuestBoardAccess(this.db, context.guestLinkId, documentName)
        : await resolveBoardAccess(this.db, context.userId, documentName);
      if (!access) {
        this.close(connection, "access-revoked");
        this.entries.delete(connection);
      } else if (access.role !== context.role) {
        this.close(connection, "access-changed");
        this.entries.delete(connection);
      }
    } catch (error) {
      // Transient database errors must not disconnect healthy clients.
      this.onError?.(error);
    }
  }

  private close(connection: Connection<ConnectionContext>, reason: string): void {
    try {
      connection.close({ code: 4403, reason });
    } catch {
      // Socket may already be closed.
    }
  }
}
