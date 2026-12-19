import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { InviteAccept } from "@/features/auth/components/invite-accept";
import { getBoardInvitePreview } from "@/features/members/server/invite-links";
import { getServerSessionUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export const metadata: Metadata = { title: "Board invitation" };
export const dynamic = "force-dynamic";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await getBoardInvitePreview(getDb(), token);
  if (result.ok && result.preview.kind === "guest") {
    redirect(`/guest/${encodeURIComponent(token)}`);
  }
  const user = await getServerSessionUser();
  if (!user) {
    redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);
  }
  if (!result.ok) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4">
        <div className="forma-rise w-full rounded-2xl border border-border bg-card p-7 text-center shadow-lg">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {result.reason === "expired" ? "This invite link has expired" : "Invite link not found"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {result.reason === "expired"
              ? "Ask a board owner for a new link."
              : "This invite link is invalid or has been revoked."}
          </p>
          <Link
            href="/dashboard"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }
  return <InviteAccept token={token} preview={result.preview} />;
}
