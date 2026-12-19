import { randomUUID } from "node:crypto";
import { Client, type Notification } from "pg";
import { lt, sql } from "drizzle-orm";
import * as Y from "yjs";
import { applyAwarenessUpdate } from "y-protocols/awareness";
import type { Hocuspocus } from "@hocuspocus/server";
import { collabSyncEvents, type Database } from "@forma/db";
import { collabMetrics } from "../observability";

export const SYNC_CHANNEL = "forma_collab_sync";
export const INVALIDATION_CHANNEL = "forma_collab_invalidation";

const MAX_INLINE_BYTES = 5_000;
const EVENT_RETENTION_MS = 5 * 60_000;
const RECONNECT_DELAY_MS = 1_000;

type SyncKind = "u" | "a";

type SyncNotification =
  | { t: SyncKind; b: string; o: string; d: string }
  | { t: "e"; id: string; o: string };

export interface SyncRelayOptions {
  db: Database;
  listenerUrl: string;
  getHocuspocus: () => Hocuspocus;
  onInvalidation?: (boardId: string) => void;
  onError?: (error: unknown) => void;
}

/**
 * Relays Yjs document updates and awareness between collaboration server
 * instances using Postgres LISTEN/NOTIFY. Vercel Functions can run multiple
 * instances for one board; without this relay, clients on different instances
 * would not receive each other's live edits or cursors.
 */
export class PostgresSyncRelay {
  private readonly instanceId = randomUUID();
  private readonly db: Database;
  private readonly listenerUrl: string;
  private readonly getHocuspocus: () => Hocuspocus;
  private readonly onInvalidation: ((boardId: string) => void) | undefined;
  private readonly onError: (error: unknown) => void;

  private client: Client | null = null;
  private started = false;
  private stopped = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(options: SyncRelayOptions) {
    this.db = options.db;
    this.listenerUrl = options.listenerUrl;
    this.getHocuspocus = options.getHocuspocus;
    this.onInvalidation = options.onInvalidation;
    this.onError =
      options.onError ?? ((error) => console.error("[collab] sync relay error", error));
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.stopped = false;
    void this.ensureConnected();
    this.cleanupTimer = setInterval(() => {
      void this.cleanupEvents();
    }, EVENT_RETENTION_MS);
    this.cleanupTimer.unref?.();
    void this.cleanupEvents();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    const client = this.client;
    this.client = null;
    if (client) {
      client.removeAllListeners();
      try {
        await client.end();
      } catch {
        // Connection may already be closed.
      }
    }
  }

  publishUpdate(boardId: string, update: Uint8Array): void {
    void this.publish(boardId, "u", update).catch((error) => this.onError(error));
  }

  publishAwareness(boardId: string, update: Uint8Array): void {
    void this.publish(boardId, "a", update).catch((error) => this.onError(error));
  }

  private async ensureConnected(): Promise<void> {
    if (this.stopped || this.client) return;
    const client = new Client({ connectionString: this.listenerUrl });
    this.client = client;
    client.on("notification", (message) => {
      void this.handleNotification(message);
    });
    client.on("error", (error) => {
      this.onError(error);
      this.dropClient(client);
      this.scheduleReconnect();
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${SYNC_CHANNEL}`);
      await client.query(`LISTEN ${INVALIDATION_CHANNEL}`);
    } catch (error) {
      this.onError(error);
      this.dropClient(client);
      this.scheduleReconnect();
    }
  }

  private dropClient(client: Client): void {
    if (this.client !== client) return;
    this.client = null;
    client.removeAllListeners();
    // Remove our notification handler if the event fired after removeAllListeners is unnecessary.
    void client.end().catch(() => undefined);
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.ensureConnected();
    }, RECONNECT_DELAY_MS);
    this.reconnectTimer.unref?.();
  }

  private async publish(boardId: string, kind: SyncKind, data: Uint8Array): Promise<void> {
    collabMetrics.inc("relay_published");
    if (data.byteLength <= MAX_INLINE_BYTES) {
      const payload = JSON.stringify({
        t: kind,
        b: boardId,
        o: this.instanceId,
        d: Buffer.from(data).toString("base64"),
      });
      await this.db.execute(sql`select pg_notify(${SYNC_CHANNEL}, ${payload})`);
      return;
    }

    const id = randomUUID();
    await this.db.insert(collabSyncEvents).values({
      id,
      boardId,
      kind,
      payload: Buffer.from(data),
    });
    const payload = JSON.stringify({ t: "e", id, o: this.instanceId });
    await this.db.execute(sql`select pg_notify(${SYNC_CHANNEL}, ${payload})`);
  }

  private async handleNotification(message: Notification): Promise<void> {
    const payload = message.payload;
    if (!payload) return;
    if (message.channel === INVALIDATION_CHANNEL) {
      this.onInvalidation?.(payload);
      return;
    }
    if (message.channel !== SYNC_CHANNEL) return;

    try {
      const parsed = JSON.parse(payload) as Partial<SyncNotification>;
      if (typeof parsed.o !== "string" || parsed.o === this.instanceId) return;
      collabMetrics.inc("relay_received");

      let boardId: string;
      let kind: SyncKind;
      let data: Uint8Array;
      if (parsed.t === "u" || parsed.t === "a") {
        const direct = parsed as Extract<SyncNotification, { t: SyncKind }>;
        if (typeof direct.b !== "string" || typeof direct.d !== "string") return;
        boardId = direct.b;
        kind = direct.t;
        data = new Uint8Array(Buffer.from(direct.d, "base64"));
      } else if (parsed.t === "e") {
        const event = parsed as Extract<SyncNotification, { t: "e" }>;
        if (typeof event.id !== "string") return;
        const rows = await this.db
          .select({
            boardId: collabSyncEvents.boardId,
            kind: collabSyncEvents.kind,
            payload: collabSyncEvents.payload,
          })
          .from(collabSyncEvents)
          .where(sql`${collabSyncEvents.id} = ${event.id}`)
          .limit(1);
        const row = rows[0];
        if (!row) return;
        boardId = row.boardId;
        kind = row.kind === "a" ? "a" : "u";
        data = new Uint8Array(row.payload);
      } else {
        return;
      }

      const document = this.getHocuspocus().documents.get(boardId);
      if (!document) return;
      if (kind === "u") {
        // Treat relayed changes like the built-in Redis extension: broadcast
        // to local connections and skip persistence hooks on this instance.
        Y.applyUpdate(document, data, { source: "redis" });
      } else {
        applyAwarenessUpdate(document.awareness, data, { source: "redis" });
      }
    } catch (error) {
      this.onError(error);
    }
  }

  private async cleanupEvents(): Promise<void> {
    if (this.stopped) return;
    try {
      await this.db
        .delete(collabSyncEvents)
        .where(lt(collabSyncEvents.createdAt, new Date(Date.now() - EVENT_RETENTION_MS)));
    } catch (error) {
      this.onError(error);
    }
  }
}
