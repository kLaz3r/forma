import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <span className="mx-auto mb-5 inline-flex size-12 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground">
          <Compass className="size-6" />
        </span>
        <p className="text-xs font-semibold uppercase tracking-widest text-subtle-foreground">404</p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">Page not found</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The page you were looking for doesn&apos;t exist, or it may have been moved or deleted.
        </p>
        <Button asChild className="mt-6">
          <Link href="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
