import { ApiError } from "./api";
import { getSessionUser, type SessionUser } from "./auth";

/**
 * Resolves the authenticated user for an API request. Identity always comes
 * from the server-validated session cookie — never from the request body.
 */
export async function requireUser(request: Request): Promise<SessionUser> {
  const user = await getSessionUser(request.headers);
  if (!user) {
    throw new ApiError(401, "UNAUTHORIZED", "You must be signed in to do that.");
  }
  return user;
}
