import Link from "next/link";
import { Check } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { FormaWordmark } from "@/components/ui/primitives";

const highlights = [
  "Infinite canvas with shapes, stickies, text and connectors",
  "Live cursors, presence and instant sync between collaborators",
  "Explicit sharing with editor and viewer roles",
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-zinc-950 text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute inset-0 forma-dot-grid opacity-20" />
        <div
          className="pointer-events-none absolute -right-24 top-1/3 size-[420px] rounded-full bg-primary/30 blur-3xl"
          aria-hidden="true"
        />
        <Link href="/" className="relative inline-flex w-fit items-center gap-2.5">
          <span className="inline-flex size-8 items-center justify-center rounded-lg bg-white text-zinc-950">
            <svg viewBox="0 0 24 24" fill="none" className="size-[18px]" aria-hidden="true">
              <rect x="3.5" y="3.5" width="9" height="9" rx="2.2" fill="currentColor" />
              <rect x="11.5" y="11.5" width="9" height="9" rx="2.2" stroke="currentColor" strokeWidth="2" />
              <path d="M15 7.5h5.5M18 4.5v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </span>
          <span className="text-[17px] font-semibold tracking-tight">Forma</span>
        </Link>

        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-balance">
            The shared canvas where ideas take shape.
          </h2>
          <ul className="mt-6 space-y-3">
            {highlights.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-zinc-300">
                <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-white">
                  <Check className="size-3" />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-end gap-3">
          <div className="w-44 -rotate-3 rounded-md border border-amber-300/40 bg-amber-100 p-3 text-sm leading-snug text-amber-950 shadow-lg">
            Sketch the flow first, polish it together.
          </div>
          <div className="w-40 rotate-2 rounded-lg border border-white/15 bg-white/10 p-3 text-sm leading-snug text-zinc-100 shadow-lg backdrop-blur">
            Two cursors, one board, zero refresh.
          </div>
        </div>
      </aside>

      <main className="relative flex items-center justify-center px-4 py-10 sm:px-8">
        <ThemeToggle className="absolute right-4 top-4 sm:right-6 sm:top-6" />
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Link href="/">
              <FormaWordmark />
            </Link>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
