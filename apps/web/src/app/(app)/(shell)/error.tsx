"use client";

import { RouteError } from "@/components/route-error";

export default function ShellError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <RouteError
      error={error}
      retry={retry}
      title="We couldn't load this page"
      message="Something went wrong while loading your workspaces or boards. Your data is safe — try again in a moment."
    />
  );
}
