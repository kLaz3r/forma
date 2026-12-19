import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import {
  firstIssueMessage,
  zodIssuesToDetails,
  type ApiErrorCode,
  type ApiErrorPayload,
} from "@forma/shared";
import { reportErrorInBackground } from "./logger";

/** Error type carrying an HTTP status and a client-safe error code. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    options: { details?: unknown; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.headers = options.headers;
  }
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    const payload: ApiErrorPayload = {
      error: {
        code: error.code,
        message: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
    };
    return NextResponse.json(payload, { status: error.status, headers: error.headers });
  }
  if (error instanceof ZodError) {
    const payload: ApiErrorPayload = {
      error: {
        code: "VALIDATION_ERROR",
        message: firstIssueMessage(error),
        details: zodIssuesToDetails(error),
      },
    };
    return NextResponse.json(payload, { status: 422 });
  }
  reportErrorInBackground(error, { source: "web-api" });
  const payload: ApiErrorPayload = {
    error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
  };
  return NextResponse.json(payload, { status: 500 });
}

/** Wraps a route handler with consistent error handling. */
export function route(handler: () => Promise<NextResponse>): Promise<NextResponse> {
  return handler().catch(errorResponse);
}

/** Parses and validates a JSON request body. */
export async function parseJsonBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ApiError(400, "BAD_REQUEST", "Request body must be valid JSON.");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ApiError(422, "VALIDATION_ERROR", firstIssueMessage(result.error), {
      details: zodIssuesToDetails(result.error),
    });
  }
  return result.data;
}

/** Validates URL search params against a Zod schema. */
export function parseQuery<T>(url: URL, schema: ZodType<T>): T {
  const raw: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    raw[key] = value;
  });
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ApiError(422, "VALIDATION_ERROR", firstIssueMessage(result.error), {
      details: zodIssuesToDetails(result.error),
    });
  }
  return result.data;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Route params that are not valid UUIDs cannot match any resource. */
export function requireUuidParam(value: string, resource = "Resource"): string {
  if (!isUuid(value)) {
    throw new ApiError(404, "NOT_FOUND", `${resource} not found.`);
  }
  return value;
}
