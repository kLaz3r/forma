import { sql } from "drizzle-orm";
import { runMigrations } from "@forma/db/migrate";
import { getAuth } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { resetRateLimits } from "@/lib/server/rate-limit";

export const BASE_URL = "http://localhost:3000";

export async function resetDatabase(): Promise<void> {
  const db = getDb();
  await runMigrations(db);
  await db.execute(
    sql`truncate table users, workspaces, workspace_members, boards, board_members, board_documents, board_snapshots restart identity cascade`,
  );
  await resetRateLimits();
}

export interface TestUser {
  id: string;
  name: string;
  email: string;
  cookie: string;
}

let userCounter = 0;

export async function signUp(name: string): Promise<TestUser> {
  userCounter += 1;
  const email = `user${userCounter}.${Date.now()}@example.com`;
  const response = await getAuth().handler(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL },
      body: JSON.stringify({ name, email, password: "correct-horse-battery" }),
    }),
  );
  if (!response.ok) {
    throw new Error(`sign-up failed (${response.status}): ${await response.text()}`);
  }
  const payload = (await response.json()) as { user: { id: string; name: string; email: string } };
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie") ?? ""];
  const sessionCookie = cookies
    .map((entry) => entry.split(";")[0] ?? "")
    .find((entry) => entry.includes("session_token="));
  if (!sessionCookie) throw new Error("sign-up did not return a session cookie");
  return {
    id: payload.user.id,
    name: payload.user.name,
    email: payload.user.email,
    cookie: sessionCookie,
  };
}

type RouteHandler<P extends Record<string, string>> = (
  request: Request,
  context: { params: Promise<P> },
) => unknown;

export interface CallOptions<P extends Record<string, string>> {
  method?: string;
  path: string;
  cookie?: string;
  body?: unknown;
  rawBody?: string;
  params?: P;
}

export interface CallResult {
  status: number;
  // Tests assert on arbitrary JSON shapes.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any;
  response: Response;
}

/** Invokes a Next.js route handler directly with a synthetic Request. */
export async function call<P extends Record<string, string> = Record<string, string>>(
  handler: RouteHandler<P>,
  options: CallOptions<P>,
): Promise<CallResult> {
  const headers: Record<string, string> = {};
  if (options.cookie) headers.cookie = options.cookie;
  let body: string | FormData | undefined;
  if (options.rawBody !== undefined) {
    body = options.rawBody;
    headers["content-type"] = "application/json";
  } else if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body);
    headers["content-type"] = "application/json";
  }
  const request = new Request(`${BASE_URL}${options.path}`, {
    method: options.method ?? (body !== undefined ? "POST" : "GET"),
    headers,
    ...(body !== undefined ? { body } : {}),
  });
  const response = (await handler(request, {
    params: Promise.resolve((options.params ?? {}) as P),
  })) as Response;
  const text = await response.text();
  let json: unknown = null;
  if (text.length > 0) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }
  return { status: response.status, json, response };
}

export function expectErrorShape(
  result: CallResult,
  status: number,
  code: string,
): void {
  if (result.status !== status) {
    throw new Error(
      `Expected status ${status} but received ${result.status}: ${JSON.stringify(result.json)}`,
    );
  }
  const error = result.json?.error;
  if (!error || error.code !== code || typeof error.message !== "string") {
    throw new Error(`Expected error code ${code}, received: ${JSON.stringify(result.json)}`);
  }
}
