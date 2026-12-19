import { eq, inArray, sql } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import {
  accounts,
  assets,
  boardMembers,
  boards,
  sessions,
  users,
  verifications,
  workspaces,
} from "@forma/db/schema";
import { deleteStoredAssets } from "./asset-storage";
import { notifyBoardAccessChanged } from "./collab-notify";
import { getAuthBaseUrl, getAuthSecret } from "./env";
import { getDb } from "./db";
import { escapeEmailHtml, invitationEmailHtml, sendEmail } from "./email";

export type SocialProviderId = "github" | "google";

/** Social providers with credentials configured in the environment. */
export function getEnabledSocialProviders(): SocialProviderId[] {
  const providers: SocialProviderId[] = [];
  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    providers.push("github");
  }
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    providers.push("google");
  }
  return providers;
}

function socialProvidersConfig() {
  const config: Record<string, { clientId: string; clientSecret: string }> = {};
  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    config.github = {
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    };
  }
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    config.google = {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    };
  }
  return config;
}

interface PendingAccountCleanup {
  pathnames: string[];
  boardIds: string[];
}

const pendingAccountCleanups = new Map<string, PendingAccountCleanup>();

/**
 * Prepares a user for deletion: deletes workspaces they own (boards, docs,
 * snapshots, memberships cascade), reassigns boards they created in other
 * people's workspaces to the workspace owner so the `created_by` restrict FK
 * does not block deletion, and records storage/board cleanup work for the
 * `afterDelete` hook.
 */
async function prepareAccountDeletion(userId: string): Promise<void> {
  const db = getDb();
  const ownedWorkspaces = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.ownerId, userId));
  const ownedWorkspaceIds = ownedWorkspaces.map((row) => row.id);

  const memberBoardRows = await db
    .select({ boardId: boardMembers.boardId })
    .from(boardMembers)
    .where(eq(boardMembers.userId, userId));
  const boardIds = new Set(memberBoardRows.map((row) => row.boardId));
  const pathnames: string[] = [];

  if (ownedWorkspaceIds.length > 0) {
    const ownedBoardRows = await db
      .select({ id: boards.id })
      .from(boards)
      .where(inArray(boards.workspaceId, ownedWorkspaceIds));
    const ownedBoardIds = ownedBoardRows.map((row) => row.id);
    for (const boardId of ownedBoardIds) boardIds.add(boardId);
    if (ownedBoardIds.length > 0) {
      const assetRows = await db
        .select({ pathname: assets.pathname })
        .from(assets)
        .where(inArray(assets.boardId, ownedBoardIds));
      pathnames.push(...assetRows.map((row) => row.pathname));
    }
    await db.delete(workspaces).where(inArray(workspaces.id, ownedWorkspaceIds));
  }

  // Boards created by this user in workspaces owned by someone else survive;
  // transfer their creator reference to the workspace owner.
  await db.execute(sql`
    update boards
    set created_by = (select owner_id from workspaces where workspaces.id = boards.workspace_id)
    where created_by = ${userId}
  `);

  pendingAccountCleanups.set(userId, { pathnames, boardIds: [...boardIds] });
}

async function finishAccountDeletion(userId: string): Promise<void> {
  const pending = pendingAccountCleanups.get(userId);
  pendingAccountCleanups.delete(userId);
  if (!pending) return;
  const db = getDb();
  if (pending.boardIds.length > 0) {
    try {
      await notifyBoardAccessChanged(db, pending.boardIds);
    } catch {
      // Best-effort invalidation; connected clients also revalidate periodically.
    }
  }
  await deleteStoredAssets(pending.pathnames);
}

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
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, token }) => {
        const base = getAuthBaseUrl().replace(/\/+$/, "");
        const url = `${base}/reset-password?token=${encodeURIComponent(token)}`;
        const text = `Hi ${user.name},\n\nWe received a request to reset your Forma password. Open this link within the next hour to choose a new password:\n\n${url}\n\nIf you didn't request this, you can safely ignore this email.`;
        await sendEmail(getDb(), {
          to: user.email,
          subject: "Reset your Forma password",
          text,
          html: invitationEmailHtml({
            heading: "Reset your password",
            intro: `Hi ${user.name}, we received a request to reset your Forma password. This link is valid for one hour.`,
            ctaLabel: "Choose a new password",
            url,
            footer: "If you didn't request this, you can safely ignore this email.",
          }),
          template: "password_reset",
        });
      },
      onPasswordReset: async ({ user }) => {
        await sendEmail(getDb(), {
          to: user.email,
          subject: "Your Forma password was changed",
          text: `Hi ${user.name},\n\nYour Forma password was just reset. If this wasn't you, reset it again immediately and contact support.`,
          html: `<div style="font-family:Inter,Arial,sans-serif;line-height:1.5"><p>Hi ${escapeEmailHtml(user.name)},</p><p>Your Forma password was just reset. If this wasn't you, reset it again immediately.</p></div>`,
          template: "password_changed",
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60,
      sendVerificationEmail: async ({ user, token }) => {
        const base = getAuthBaseUrl().replace(/\/+$/, "");
        const url = `${base}/verify-email?token=${encodeURIComponent(token)}`;
        const text = `Hi ${user.name},\n\nWelcome to Forma! Confirm your email address to verify your account:\n\n${url}\n\nThis link is valid for one hour.`;
        await sendEmail(getDb(), {
          to: user.email,
          subject: "Verify your Forma email address",
          text,
          html: invitationEmailHtml({
            heading: "Confirm your email",
            intro: `Hi ${user.name}, welcome to Forma! Confirm your email address to finish setting up your account.`,
            ctaLabel: "Verify email",
            url,
            footer: "If you didn't create a Forma account, you can ignore this email.",
          }),
          template: "email_verification",
        });
      },
    },
    socialProviders: socialProvidersConfig(),
    user: {
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          await prepareAccountDeletion(user.id);
        },
        afterDelete: async (user) => {
          await finishAccountDeletion(user.id);
        },
      },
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
        "/request-password-reset": { window: 60, max: 10 },
        "/send-verification-email": { window: 60, max: 5 },
        "/delete-user": { window: 60, max: 5 },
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
  emailVerified: boolean;
}

/** Resolves the signed-in user from request headers (cookie session). */
export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({ headers });
  if (!session?.user) return null;
  const user = session.user as {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    emailVerified?: boolean;
  };
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.image ?? null,
    emailVerified: Boolean(user.emailVerified),
  };
}

/** Session lookup for Server Components (reads the incoming request headers). */
export async function getServerSessionUser(): Promise<SessionUser | null> {
  const { headers } = await import("next/headers");
  const headerList = await headers();
  return getSessionUser(headerList);
}
