"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, PenLine } from "lucide-react";
import type { BoardDto, GuestSessionDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { apiFetch, errorMessage } from "@/lib/api-client";

const GUEST_NAME_KEY = "forma-guest-name";

export function GuestStart() {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [title, setTitle] = React.useState("Untitled board");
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

  async function start(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const trimmedName = name.trim();
    const trimmedTitle = title.trim();
    if (trimmedName.length < 2) {
      setError("Enter a name with at least 2 characters.");
      return;
    }
    if (!trimmedTitle) {
      setError("Enter a board title.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch<{
        data: { board: BoardDto; guest: GuestSessionDto };
      }>("/api/guests/boards", {
        method: "POST",
        json: { name: trimmedName, title: trimmedTitle },
      });
      try {
        window.localStorage.setItem(GUEST_NAME_KEY, trimmedName);
      } catch {
        // Ignore storage failures.
      }
      router.push(`/boards/${response.data.board.id}`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not start a guest board."));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4">
      <form
        onSubmit={(event) => void start(event)}
        className="forma-rise w-full rounded-2xl border border-border bg-card p-7 shadow-lg"
        data-testid="guest-start-form"
      >
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
          <PenLine className="size-6" />
        </span>
        <h1 className="text-center text-xl font-semibold tracking-tight text-foreground">
          Start a board as a guest
        </h1>
        <p className="mt-1.5 text-center text-sm text-muted-foreground">
          No account needed. Pick a name, create a live canvas and share it with a guest link.
        </p>
        <div className="mt-5 space-y-4 text-left">
          <div className="space-y-1.5">
            <Label htmlFor="guest-start-name">Your name</Label>
            <Input
              id="guest-start-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError(null);
              }}
              maxLength={60}
              autoComplete="name"
              placeholder="e.g. Alex"
              data-testid="guest-start-name"
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="guest-start-title">Board title</Label>
            <Input
              id="guest-start-title"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (error) setError(null);
              }}
              maxLength={80}
              placeholder="Untitled board"
              data-testid="guest-start-title"
            />
          </div>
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
          data-testid="guest-start-submit"
        >
          {busy ? "Creating board…" : "Start board"} {!busy ? <ArrowRight /> : null}
        </Button>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          <Link href="/" className="underline-offset-4 hover:underline">
            Back to Forma
          </Link>
        </p>
      </form>
    </div>
  );
}
