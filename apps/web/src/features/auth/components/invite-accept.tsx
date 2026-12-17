"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Users } from "lucide-react";
import type { BoardDto, BoardInvitePreviewDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { apiFetch, errorMessage } from "@/lib/api-client";

export function InviteAccept({
  token,
  preview,
}: {
  token: string;
  preview: BoardInvitePreviewDto;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function accept() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch<{ data: BoardDto }>(
        `/api/invites/${encodeURIComponent(token)}`,
        { method: "POST" },
      );
      router.push(`/boards/${response.data.id}`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not accept this invitation."));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4">
      <div className="forma-rise w-full rounded-2xl border border-border bg-card p-7 text-center shadow-lg">
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
          <Users className="size-6" />
        </span>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Join “{preview.boardTitle}”
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          You&apos;ve been invited to collaborate on this board in {preview.workspaceName}.
        </p>
        <div className="mt-4 flex justify-center">
          <Badge variant={preview.role === "editor" ? "primary" : "outline"}>
            {preview.role === "editor" ? "Editor access" : "Viewer access"}
          </Badge>
        </div>
        {error ? (
          <p role="alert" className="mt-4 rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button className="mt-6 w-full" size="lg" disabled={busy} onClick={() => void accept()}>
          {busy ? "Joining…" : `Join as ${preview.role}`} {!busy ? <ArrowRight /> : null}
        </Button>
        <p className="mt-4 text-xs text-muted-foreground">
          <Link href="/dashboard" className="underline-offset-4 hover:underline">
            Back to dashboard
          </Link>
        </p>
      </div>
    </div>
  );
}
