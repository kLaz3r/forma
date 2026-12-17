import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { accounts, sessions, users, verifications } from "@forma/db/schema";
import { getAuthBaseUrl, getAuthSecret } from "./env";
import { getDb } from "./db";

function createAuth() {
  return betterAuth({
    baseURL: getAuthBaseUrl(),
    secret: getAuthSecret(),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      enabled: process.env.FORMA_DISABLE_AUTH_RATE_LIMIT !== "1",
      window: 60,
      max: 120,
      customRules: {
        "/sign-in/email": { window: 60, max: 20 },
        "/sign-up/email": { window: 60, max: 20 },
      },
    },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  });
}

export type FormaAuth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { __formaAuth?: FormaAuth };

/** Lazily created Better Auth instance (server-side only). */
export function getAuth(): FormaAuth {
  if (!globalForAuth.__formaAuth) {
    globalForAuth.__formaAuth = createAuth();
  }
  return globalForAuth.__formaAuth;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

/** Resolves the signed-in user from request headers (cookie session). */
export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({ headers });
  if (!session?.user) return null;
  const user = session.user as { id: string; name: string; email: string; image?: string | null };
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.image ?? null,
  };
}

/** Session lookup for Server Components (reads the incoming request headers). */
export async function getServerSessionUser(): Promise<SessionUser | null> {
  const { headers } = await import("next/headers");
  const headerList = await headers();
  return getSessionUser(headerList);
}
