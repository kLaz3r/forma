"use client";

import { RouteError } from "@/components/route-error";

export default function BoardError({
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
      fullScreen
      title="We couldn't open this board"
      message="Something went wrong while loading the board. Your saved work is safe — try again or return to the dashboard."
    />
  );
}
