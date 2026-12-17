"use client";

import { RouteError } from "@/components/route-error";

export default function RootError({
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
      title="Something went wrong"
      message="An unexpected error occurred while loading this page. Try again, or head back to your dashboard."
    />
  );
}
