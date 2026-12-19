import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { NextResponse } from "next/server";
import { LIMITS } from "@forma/shared";
import { getCollabJwtSecret } from "./env";

const GUEST_COOKIE_PREFIX = "forma_guest_";
const GUEST_SESSION_ISSUER = "forma-web";
const GUEST_SESSION_AUDIENCE = "forma-guest";

const textEncoder = new TextEncoder();

/** Verified identity stored in a board-scoped guest session cookie. */
export interface GuestSession {
  guestId: string;
  boardId: string;
  linkId: string;
  name: string;
}

function key(): Uint8Array {
  return textEncoder.encode(getCollabJwtSecret());
}

export function guestCookieName(boardId: string): string {
  return `${GUEST_COOKIE_PREFIX}${boardId}`;
}

export function newGuestSessionId(): string {
  return randomUUID();
}

export async function signGuestSessionToken(session: GuestSession): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    boardId: session.boardId,
    linkId: session.linkId,
    name: session.name,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(session.guestId)
    .setIssuer(GUEST_SESSION_ISSUER)
    .setAudience(GUEST_SESSION_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + LIMITS.guestSessionTtlSeconds)
    .sign(key());
}

export async function verifyGuestSessionToken(token: string): Promise<GuestSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), {
      issuer: GUEST_SESSION_ISSUER,
      audience: GUEST_SESSION_AUDIENCE,
      algorithms: ["HS256"],
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.boardId !== "string" ||
      typeof payload.linkId !== "string" ||
      typeof payload.name !== "string"
    ) {
      return null;
    }
    return {
      guestId: payload.sub,
      boardId: payload.boardId,
      linkId: payload.linkId,
      name: payload.name,
    };
  } catch {
    return null;
  }
}

function parseCookies(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const rawValue = part.slice(index + 1).trim();
    let value = rawValue;
    try {
      value = decodeURIComponent(rawValue);
    } catch {
      // Keep the raw value when it is not percent-encoded.
    }
    cookies.set(name, value);
  }
  return cookies;
}

export async function getGuestSessionFromHeaders(
  headers: Headers,
  boardId: string,
): Promise<GuestSession | null> {
  const token = parseCookies(headers.get("cookie")).get(guestCookieName(boardId));
  if (!token) return null;
  const session = await verifyGuestSessionToken(token);
  if (!session || session.boardId !== boardId) return null;
  return session;
}

/** Reads and verifies every guest cookie attached to a request. */
export async function getGuestSessionsFromRequest(request: Request): Promise<GuestSession[]> {
  const cookies = parseCookies(request.headers.get("cookie"));
  const sessions: GuestSession[] = [];
  for (const [name, token] of cookies) {
    if (!name.startsWith(GUEST_COOKIE_PREFIX)) continue;
    const session = await verifyGuestSessionToken(token);
    if (!session) continue;
    if (name !== guestCookieName(session.boardId)) continue;
    sessions.push(session);
  }
  return sessions;
}

export function attachGuestSessionCookie(
  response: NextResponse,
  session: GuestSession,
  token: string,
): void {
  response.cookies.set(guestCookieName(session.boardId), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: LIMITS.guestSessionTtlSeconds,
  });
}

export function clearGuestSessionCookie(response: NextResponse, boardId: string): void {
  response.cookies.set(guestCookieName(boardId), "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
