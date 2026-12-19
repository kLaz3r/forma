import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GuestJoin } from "@/features/auth/components/guest-join";
import { getBoardInvitePreview } from "@/features/members/server/invite-links";
import { getDb } from "@/lib/server/db";

export const metadata: Metadata = { title: "Join board as guest" };
export const dynamic = "force-dynamic";

export default async function GuestInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await getBoardInvitePreview(getDb(), token);
  if (!result.ok) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4">
        <div className="forma-rise w-full rounded-2xl border border-border bg-card p-7 text-center shadow-lg">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {result.reason === "expired" ? "This guest link has expired" : "Guest link not found"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {result.reason === "expired"
              ? "Ask a board owner for a new guest link."
              : "This guest link is invalid or has been revoked."}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
          >
            Back to Forma
          </Link>
        </div>
      </div>
    );
  }
  if (result.preview.kind !== "guest") {
    redirect(`/invite/${encodeURIComponent(token)}`);
  }
  return <GuestJoin token={token} preview={result.preview} />;
}
