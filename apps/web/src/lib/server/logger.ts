type LogLevel = "debug" | "info" | "warn" | "error";

export type LogFields = Record<string, unknown>;

const startedAt = Date.now();

const counters = {
  apiErrors: 0,
  reportedErrors: 0,
};

export function getUptimeSeconds(): number {
  return Math.round((Date.now() - startedAt) / 1000);
}

export function getErrorCounters(): { apiErrors: number; reportedErrors: number } {
  return { ...counters };
}

export function newRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      ...(error.stack ? { stack: error.stack } : {}),
      ...("code" in error ? { code: (error as { code?: unknown }).code } : {}),
    };
  }
  if (typeof error === "object" && error !== null) {
    return { value: error as Record<string, unknown> };
  }
  return { value: String(error) };
}

function emit(level: LogLevel, event: string, fields: LogFields = {}): void {
  const record = {
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
  };
  const line = JSON.stringify(record);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function logInfo(event: string, fields?: LogFields): void {
  emit("info", event, fields);
}

export function logWarn(event: string, fields?: LogFields): void {
  emit("warn", event, fields);
}

export function logError(event: string, error?: unknown, fields?: LogFields): void {
  emit("error", event, {
    ...fields,
    ...(error !== undefined ? { error: serializeError(error) } : {}),
  });
}

export interface ErrorReportContext extends LogFields {
  source: "web-api" | "next" | "collaboration" | "client";
  requestId?: string | undefined;
  path?: string | undefined;
  method?: string | undefined;
  routePath?: string | undefined;
}

/**
 * Logs an error as structured JSON and, when `FORMA_ERROR_REPORT_URL` is
 * configured, forwards it to an external collector (e.g. a Sentry webhook or
 * an OpenTelemetry collector endpoint). Reporting failures are swallowed so
 * they never affect the request path.
 */
export async function reportError(error: unknown, context: ErrorReportContext): Promise<void> {
  logError("error_report", error, context);
  if (context.source === "web-api") counters.apiErrors += 1;
  const url = process.env.FORMA_ERROR_REPORT_URL;
  if (!url) return;
  counters.reportedErrors += 1;
  const payload = {
    timestamp: new Date().toISOString(),
    service: context.source === "collaboration" ? "forma-collaboration" : "forma-web",
    environment: process.env.NODE_ENV ?? "development",
    release: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.npm_package_version ?? "dev",
    error: serializeError(error),
    context,
  };
  try {
    await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.FORMA_ERROR_REPORT_TOKEN
          ? { Authorization: `Bearer ${process.env.FORMA_ERROR_REPORT_TOKEN}` }
          : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2_000),
    });
  } catch (reportingError) {
    emit("warn", "error_report_failed", {
      ...(reportingError instanceof Error ? { message: reportingError.message } : {}),
    });
  }
}

/** Fire-and-forget variant for call sites that cannot await. */
export function reportErrorInBackground(error: unknown, context: ErrorReportContext): void {
  void reportError(error, context);
}
