import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AccessDenied({
  title = "You don't have access to this page",
  message,
  code = "403",
}: {
  title?: string;
  message: string;
  code?: string;
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <span className="mx-auto mb-5 inline-flex size-12 items-center justify-center rounded-xl bg-destructive-soft text-destructive">
          <ShieldAlert className="size-6" />
        </span>
        <p className="text-xs font-semibold uppercase tracking-widest text-subtle-foreground">
          {code} · Access denied
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{message}</p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Button asChild>
            <Link href="/dashboard">
              <ArrowLeft /> Back to dashboard
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
