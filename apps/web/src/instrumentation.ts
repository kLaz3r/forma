import type { Instrumentation } from "next";
import { logInfo, reportError } from "./lib/server/logger";

export function register(): void {
  logInfo("server_start", {
    runtime: process.env.NEXT_RUNTIME ?? "nodejs",
    nodeVersion: process.version,
    release: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
  });
}

function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Next.js server error hook: reports unhandled render/route/action/proxy
 * errors with request context. Forwarding to an external collector is opt-in
 * through `FORMA_ERROR_REPORT_URL`.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const requestId = headerValue(request.headers, "x-request-id");
  await reportError(error, {
    source: "next",
    requestId,
    path: request.path,
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
