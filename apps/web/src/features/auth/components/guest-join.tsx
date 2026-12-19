"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, UserRound } from "lucide-react";
import type { BoardDto, BoardInvitePreviewDto, GuestSessionDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/primitives";
import { apiFetch, errorMessage } from "@/lib/api-client";

const GUEST_NAME_KEY = "forma-guest-name";

export function GuestJoin({
  token,
  preview,
}: {
  token: string;
  preview: BoardInvitePreviewDto;
}) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(GUEST_NAME_KEY);
      if (saved) setName(saved);
    } catch {
      // Local storage may be unavailable (private mode); that is fine.
    }
  }, []);

  async function join(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Enter a name with at least 2 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch<{
        data: { board: BoardDto; guest: GuestSessionDto };
      }>("/api/guests/join", {
        method: "POST",
        json: { token, name: trimmed },
      });
      try {
        window.localStorage.setItem(GUEST_NAME_KEY, trimmed);
      } catch {
        // Ignore storage failures.
      }
      router.push(`/boards/${response.data.board.id}`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not join this board."));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4">
      <form
        onSubmit={(event) => void join(event)}
        className="forma-rise w-full rounded-2xl border border-border bg-card p-7 text-center shadow-lg"
        data-testid="guest-join-form"
      >
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
          <UserRound className="size-6" />
        </span>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Join “{preview.boardTitle}” as a guest
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          You were invited to collaborate on this board in {preview.workspaceName}. No account is
          needed — pick a name to show to other people on the board.
        </p>
        <div className="mt-4 flex justify-center">
          <Badge variant={preview.role === "editor" ? "primary" : "outline"}>
            {preview.role === "editor" ? "Editor access" : "Viewer access"}
          </Badge>
        </div>
        <div className="mt-5 space-y-1.5 text-left">
          <Label htmlFor="guest-name">Your name</Label>
          <Input
            id="guest-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            maxLength={60}
            autoComplete="name"
            placeholder="e.g. Alex"
            data-testid="guest-name-input"
            autoFocus
          />
        </div>
        {error ? (
          <p role="alert" className="mt-4 rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          className="mt-5 w-full"
          size="lg"
          disabled={busy}
          data-testid="guest-join-submit"
        >
          {busy ? "Joining…" : "Join as guest"} {!busy ? <ArrowRight /> : null}
        </Button>
        <p className="mt-4 text-xs text-muted-foreground">
          <Link href="/" className="underline-offset-4 hover:underline">
            Back to Forma
          </Link>
        </p>
      </form>
    </div>
  );
}
