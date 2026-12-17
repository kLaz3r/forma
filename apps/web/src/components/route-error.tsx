"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function errorDigest(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "digest" in error) {
    const digest = (error as { digest?: unknown }).digest;
    return typeof digest === "string" ? digest : undefined;
  }
  return undefined;
}

/**
 * Shared fallback for route-level error boundaries. Shows a recovery action
 * and logs the error for debugging without exposing internals to the user.
 */
export function RouteError({
  error,
  retry,
  title = "Something went wrong",
  message = "An unexpected error occurred while loading this page. Please try again.",
  fullScreen = false,
}: {
  error: unknown;
  retry: () => void;
  title?: string;
  message?: string;
  fullScreen?: boolean;
}) {
  React.useEffect(() => {
    console.error("[route-error]", error);
  }, [error]);

  const digest = errorDigest(error);

  return (
    <div
      className={cn(
        "flex items-center justify-center px-4",
        fullScreen ? "min-h-dvh bg-canvas" : "min-h-[60vh]",
      )}
      data-testid="route-error"
    >
      <div
        role="alert"
        className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm"
      >
        <span className="mx-auto mb-5 inline-flex size-12 items-center justify-center rounded-xl bg-destructive-soft text-destructive">
          <AlertTriangle className="size-6" />
        </span>
        <p className="text-xs font-semibold uppercase tracking-widest text-subtle-foreground">
          Unexpected error
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{message}</p>
        {digest ? (
          <p className="mt-3 text-xs text-subtle-foreground">Reference: {digest}</p>
        ) : null}
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Button onClick={retry} data-testid="route-error-retry">
            <RotateCcw /> Try again
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">
              <ArrowLeft /> Back to dashboard
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
