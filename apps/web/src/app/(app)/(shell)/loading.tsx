export default function ShellLoading() {
  return (
    <div
      className="grid gap-8 lg:grid-cols-[248px_minmax(0,1fr)]"
      role="status"
      aria-label="Loading"
      data-testid="shell-loading"
    >
      <div className="hidden space-y-2 lg:block">
        <div className="mb-2 h-3 w-24 animate-pulse rounded bg-surface-muted" />
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-9 animate-pulse rounded-lg bg-surface-muted" />
        ))}
      </div>
      <div className="min-w-0 space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="h-7 w-48 animate-pulse rounded-md bg-surface-muted" />
            <div className="h-4 w-64 max-w-[60vw] animate-pulse rounded bg-surface-muted" />
          </div>
          <div className="h-9 w-28 shrink-0 animate-pulse rounded-md bg-surface-muted" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-40 animate-pulse rounded-xl border border-border bg-card"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
