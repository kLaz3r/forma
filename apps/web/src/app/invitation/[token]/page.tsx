import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  InvitationResponse,
  InvitationStatusCard,
} from "@/features/auth/components/invitation-response";
import { getInvitationPreviewByToken } from "@/features/invitations/server/service";
import { getServerSessionUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export const metadata: Metadata = { title: "Invitation" };
export const dynamic = "force-dynamic";

function statusCopy(status: string): { title: string; message: string } {
  switch (status) {
    case "expired":
      return {
        title: "This invitation has expired",
        message: "Ask the person who invited you to resend a new invitation.",
      };
    case "accepted":
      return {
        title: "Invitation already accepted",
        message: "This invitation has already been accepted.",
      };
    case "rejected":
      return {
        title: "Invitation declined",
        message: "This invitation was declined. Ask for a new invitation if needed.",
      };
    case "revoked":
      return {
        title: "Invitation revoked",
        message: "This invitation is no longer valid.",
      };
    default:
      return {
        title: "Invitation unavailable",
        message: "This invitation link is invalid.",
      };
  }
}

export default async function InvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const user = await getServerSessionUser();
  if (!user) {
    redirect(`/sign-in?next=${encodeURIComponent(`/invitation/${token}`)}`);
  }
  const preview = await getInvitationPreviewByToken(getDb(), token);
  if (!preview) {
    return (
      <InvitationStatusCard
        title="Invitation not found"
        message="This invitation link is invalid or has been removed."
      />
    );
  }
  if (preview.status !== "pending") {
    const copy = statusCopy(preview.status);
    return <InvitationStatusCard title={copy.title} message={copy.message} />;
  }
  if (preview.email.toLowerCase() !== user.email.trim().toLowerCase()) {
    return (
      <InvitationStatusCard
        title="Wrong account"
        message={`This invitation was sent to ${preview.email}, but you are signed in as ${user.email}. Sign in with the invited email address to respond.`}
      />
    );
  }
  return <InvitationResponse token={token} preview={preview} />;
}
