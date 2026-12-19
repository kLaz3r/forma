import { Spinner } from "@/components/ui/primitives";

export default function BoardLoading() {
  return (
    <div
      className="flex h-dvh w-full flex-col overflow-hidden bg-canvas"
      role="status"
      aria-label="Opening board"
      data-testid="board-loading"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card/95 px-3">
        <div className="size-8 animate-pulse rounded-md bg-surface-muted" />
        <div className="h-5 w-40 animate-pulse rounded bg-surface-muted" />
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden h-8 w-24 animate-pulse rounded-md bg-surface-muted sm:block" />
          <div className="size-8 animate-pulse rounded-full bg-surface-muted" />
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center">
        <span className="inline-flex items-center gap-2.5 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground shadow-sm">
          <Spinner className="text-primary" /> Opening board…
        </span>
      </div>
    </div>
  );
}
