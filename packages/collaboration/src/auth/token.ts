import { SignJWT, errors as joseErrors, jwtVerify } from "jose";
import {
  COLLAB_TOKEN_AUDIENCE,
  COLLAB_TOKEN_ISSUER,
  LIMITS,
  type CollabTokenClaims,
} from "@forma/shared";

const textEncoder = new TextEncoder();

function keyFromSecret(secret: string): Uint8Array {
  if (secret.length < 16) {
    throw new Error("COLLAB_JWT_SECRET must be at least 16 characters long.");
  }
  return textEncoder.encode(secret);
}

export interface SignCollabTokenInput {
  userId: string;
  boardId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  /** Present for guest sessions; binds the token to an active guest invite link. */
  guestLinkId?: string;
  ttlSeconds?: number;
}

/**
 * Signs a short-lived, board-scoped collaboration token. The token proves the
 * user's identity to the collaboration server; it deliberately carries no
 * role, because permissions are always re-read from the database on connect.
 */
export async function signCollabToken(
  input: SignCollabTokenInput,
  secret: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const ttl = input.ttlSeconds ?? LIMITS.collabTokenTtlSeconds;
  return new SignJWT({
    boardId: input.boardId,
    name: input.name,
    email: input.email,
    avatarUrl: input.avatarUrl,
    ...(input.guestLinkId
      ? { kind: "guest", guestLinkId: input.guestLinkId }
      : { kind: "user" }),
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(input.userId)
    .setIssuer(COLLAB_TOKEN_ISSUER)
    .setAudience(COLLAB_TOKEN_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + ttl)
    .sign(keyFromSecret(secret));
}

export type VerifyCollabTokenResult =
  | { ok: true; claims: CollabTokenClaims }
  | { ok: false; reason: "expired" | "invalid" };

export async function verifyCollabToken(
  token: string,
  secret: string,
): Promise<VerifyCollabTokenResult> {
  if (!token) return { ok: false, reason: "invalid" };
  try {
    const { payload } = await jwtVerify(token, keyFromSecret(secret), {
      issuer: COLLAB_TOKEN_ISSUER,
      audience: COLLAB_TOKEN_AUDIENCE,
      algorithms: ["HS256"],
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.boardId !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.email !== "string"
    ) {
      return { ok: false, reason: "invalid" };
    }
    const kind = payload.kind;
    if (kind !== undefined && kind !== "user" && kind !== "guest") {
      return { ok: false, reason: "invalid" };
    }
    if (kind === "guest" && typeof payload.guestLinkId !== "string") {
      return { ok: false, reason: "invalid" };
    }
    const claims: CollabTokenClaims = {
      sub: payload.sub,
      boardId: payload.boardId,
      name: payload.name,
      email: payload.email,
      avatarUrl: typeof payload.avatarUrl === "string" ? payload.avatarUrl : null,
      ...(kind === "guest"
        ? { kind: "guest" as const, guestLinkId: payload.guestLinkId as string }
        : kind === "user"
          ? { kind: "user" as const }
          : {}),
      iat: payload.iat,
      exp: payload.exp,
      iss: payload.iss,
      aud: typeof payload.aud === "string" ? payload.aud : undefined,
    };
    return { ok: true, claims };
  } catch (error) {
    if (error instanceof joseErrors.JWTExpired) {
      return { ok: false, reason: "expired" };
    }
    return { ok: false, reason: "invalid" };
  }
}
