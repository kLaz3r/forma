import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { initialsFor, presenceColorFor } from "@forma/shared";
import { cn } from "@/lib/utils";

/* Badge ------------------------------------------------------------------ */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 [&_svg]:size-3",
  {
    variants: {
      variant: {
        neutral: "border-border bg-surface-muted text-muted-foreground",
        primary: "border-transparent bg-primary-soft text-primary-soft-foreground",
        success: "border-transparent bg-success-soft text-success",
        warning: "border-transparent bg-warning-soft text-warning",
        destructive: "border-transparent bg-destructive-soft text-destructive",
        outline: "border-border-strong bg-card text-foreground",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

/* Avatar ----------------------------------------------------------------- */
export function Avatar({
  name,
  src,
  seed,
  size = "md",
  className,
}: {
  name: string;
  src?: string | null;
  seed?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const sizes = {
    xs: "size-6 text-[10px]",
    sm: "size-7 text-[11px]",
    md: "size-8 text-xs",
    lg: "size-10 text-sm",
  } as const;
  const color = presenceColorFor(seed ?? name);
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold text-white ring-2 ring-card",
        sizes[size],
        className,
      )}
      style={{ backgroundColor: color }}
      aria-hidden="true"
      title={name}
    >
      {src ? (
        <img src={src} alt="" width={64} height={64} loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        initialsFor(name)
      )}
    </span>
  );
}

/* Spinner ---------------------------------------------------------------- */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin", className)} aria-hidden="true" />;
}

/* Brand mark ------------------------------------------------------------- */
export function FormaMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs",
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[18px]">
        <rect x="3.5" y="3.5" width="9" height="9" rx="2.2" fill="currentColor" />
        <rect
          x="11.5"
          y="11.5"
          width="9"
          height="9"
          rx="2.2"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path d="M15 7.5h5.5M18 4.5v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function FormaWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <FormaMark />
      <span className="text-[17px] font-semibold tracking-tight text-foreground">Forma</span>
    </span>
  );
}
