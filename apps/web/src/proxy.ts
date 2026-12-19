import { NextResponse, type NextRequest } from "next/server";

const REQUEST_ID_HEADER = "x-request-id";

function makeRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Assigns a request id to every request, propagates it to the route handler
 * through a request header, and logs one structured access line for API
 * requests. Security headers are configured in `next.config.ts`.
 */
export function proxy(request: NextRequest): NextResponse {
  const incoming = request.headers.get(REQUEST_ID_HEADER);
  const requestId = incoming && incoming.length <= 128 ? incoming : makeRequestId();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: "info",
        event: "http_request",
        requestId,
        method: request.method,
        path: `${pathname}${search}`,
      }),
    );
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml)$).*)",
  ],
};
