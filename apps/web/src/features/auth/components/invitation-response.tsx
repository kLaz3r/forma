"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Mail, Users, X } from "lucide-react";
import type { InvitationPreviewDto, InvitationResponseDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { Badge, Spinner } from "@/components/ui/primitives";
import { apiFetch, errorMessage } from "@/lib/api-client";

function roleLabel(preview: InvitationPreviewDto): string {
  if (preview.scope === "workspace") return "Member access";
  return preview.role === "viewer" ? "Viewer access" : "Editor access";
}

export function InvitationResponse({
  token,
  preview,
}: {
  token: string;
  preview: InvitationPreviewDto;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<"accept" | "reject" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<"accepted" | "rejected" | null>(null);

  async function respond(action: "accept" | "reject") {
    if (busy) return;
    setBusy(action);
    setError(null);
    try {
      const response = await apiFetch<{ data: InvitationResponseDto }>(
        `/api/invitation-tokens/${encodeURIComponent(token)}`,
        { method: "POST", json: { action } },
      );
      if (action === "accept") {
        setResult("accepted");
        const { boardId, workspaceId } = response.data;
        if (boardId) router.push(`/boards/${boardId}`);
        else if (workspaceId) router.push(`/workspaces/${workspaceId}`);
        else router.push("/dashboard");
        router.refresh();
      } else {
        setResult("rejected");
        router.refresh();
      }
    } catch (err) {
      setError(errorMessage(err, "Could not respond to this invitation."));
      setBusy(null);
    }
  }

  if (result === "rejected") {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4">
        <div className="forma-rise w-full rounded-2xl border border-border bg-card p-7 text-center shadow-lg">
          <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground">
            <X className="size-6" />
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Invitation declined
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            You won&apos;t be added to “{preview.targetName}”. The inviter has been notified.
          </p>
          <Link
            href="/dashboard"
            className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4">
      <div
        className="forma-rise w-full rounded-2xl border border-border bg-card p-7 text-center shadow-lg"
        data-testid="invitation-response"
      >
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
          {preview.scope === "board" ? <Users className="size-6" /> : <Mail className="size-6" />}
        </span>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Join “{preview.targetName}”
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {preview.inviterName} invited you to join this {preview.scope} on Forma.
        </p>
        <div className="mt-4 flex justify-center">
          <Badge variant={preview.role === "viewer" ? "outline" : "primary"}>
            {roleLabel(preview)}
          </Badge>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          This invitation expires {new Date(preview.expiresAt).toLocaleString()}.
        </p>
        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Button
            className="flex-1"
            size="lg"
            disabled={busy !== null || result !== null}
            data-testid="invitation-accept"
            onClick={() => void respond("accept")}
          >
            {busy === "accept" ? (
              <Spinner />
            ) : (
              <Check />
            )}
            {result === "accepted" ? "Accepted" : `Join as ${preview.scope === "board" ? preview.role : "member"}`}
          </Button>
          <Button
            variant="outline"
            size="lg"
            disabled={busy !== null || result !== null}
            data-testid="invitation-reject"
            onClick={() => void respond("reject")}
          >
            {busy === "reject" ? <Spinner /> : <X />} Decline
          </Button>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          <Link href="/dashboard" className="underline-offset-4 hover:underline">
            Back to dashboard
          </Link>
        </p>
      </div>
    </div>
  );
}

export function InvitationStatusCard({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4">
      <div className="forma-rise w-full rounded-2xl border border-border bg-card p-7 text-center shadow-lg">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
        >
          Back to dashboard <ArrowRight className="ml-1 size-4" />
        </Link>
      </div>
    </div>
  );
}
