type LogLevel = "debug" | "info" | "warn" | "error";

const startedAt = Date.now();

class MetricsRegistry {
  private readonly counters = new Map<string, number>();
  private readonly gauges = new Map<string, number>();

  inc(name: string, by = 1): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + by);
  }

  set(name: string, value: number): void {
    this.gauges.set(name, value);
  }

  snapshot(): { counters: Record<string, number>; gauges: Record<string, number> } {
    return {
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
    };
  }

  /** Prometheus text exposition format (minimal, no external dependency). */
  toPrometheus(): string {
    const lines: string[] = [];
    for (const [name, value] of this.counters) {
      lines.push(`# TYPE forma_collab_${name} counter`);
      lines.push(`forma_collab_${name} ${value}`);
    }
    for (const [name, value] of this.gauges) {
      lines.push(`# TYPE forma_collab_${name} gauge`);
      lines.push(`forma_collab_${name} ${value}`);
    }
    return `${lines.join("\n")}\n`;
  }
}

export const collabMetrics = new MetricsRegistry();

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }
  return { value: String(error) };
}

function emit(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, service: "forma-collab", ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function logInfo(event: string, fields?: Record<string, unknown>): void {
  emit("info", event, fields);
}

export function logWarn(event: string, fields?: Record<string, unknown>): void {
  emit("warn", event, fields);
}

export function logError(event: string, error?: unknown, fields?: Record<string, unknown>): void {
  emit("error", event, {
    ...fields,
    ...(error !== undefined ? { error: serializeError(error) } : {}),
  });
}

/**
 * Logs a background error and optionally forwards it to an external collector
 * when `FORMA_ERROR_REPORT_URL` is set. Never throws.
 */
export function reportBackgroundError(
  error: unknown,
  fields: Record<string, unknown> = {},
): void {
  logError("background_error", error, fields);
  const url = process.env.FORMA_ERROR_REPORT_URL;
  if (!url) return;
  collabMetrics.inc("errors_reported");
  void fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.FORMA_ERROR_REPORT_TOKEN
        ? { Authorization: `Bearer ${process.env.FORMA_ERROR_REPORT_TOKEN}` }
        : {}),
    },
    body: JSON.stringify({
      timestamp: new Date().toISOString(),
      service: "forma-collaboration",
      environment: process.env.NODE_ENV ?? "development",
      release: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
      error: serializeError(error),
      context: fields,
    }),
    signal: AbortSignal.timeout(2_000),
  }).catch(() => undefined);
}

export function uptimeSeconds(): number {
  return Math.round((Date.now() - startedAt) / 1000);
}
