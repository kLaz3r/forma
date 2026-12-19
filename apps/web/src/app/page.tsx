import Link from "next/link";
import {
  ArrowRight,
  MousePointer2,
  PenLine,
  StickyNote,
  Users,
  Zap,
  Shapes,
  MousePointerClick,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, FormaWordmark } from "@/components/ui/primitives";
import { getServerSessionUser } from "@/lib/server/auth";

export default async function LandingPage() {
  const user = await getServerSessionUser();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-panel border-b border-border/70 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <FormaWordmark />
          <nav className="flex items-center gap-2">
            {user ? (
              <Button asChild size="sm">
                <Link href="/dashboard">
                  Open dashboard <ArrowRight />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/sign-in">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/sign-up">Get started</Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 forma-dot-grid opacity-[0.35] [mask-image:radial-gradient(ellipse_at_center,black,transparent_72%)]" />
          <div className="relative mx-auto w-full max-w-6xl px-4 pb-16 pt-20 text-center sm:px-6 sm:pt-24">
            <Badge variant="primary" className="mb-5 px-3 py-1 text-xs">
              <Zap className="size-3" /> Real-time collaborative whiteboard
            </Badge>
            <h1 className="mx-auto max-w-3xl text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-6xl">
              Think together on an infinite canvas.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
              Forma is a calm, fast visual workspace for brainstorming, sketching flows and
              mapping ideas, with live cursors, presence and effortless sharing.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href={user ? "/dashboard" : "/sign-up"}>
                  {user ? "Open dashboard" : "Start sketching for free"} <ArrowRight />
                </Link>
              </Button>
              {!user ? (
                <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                  <Link href="/guest/new">Start a board as guest</Link>
                </Button>
              ) : null}
              <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                <Link href={user ? "/dashboard" : "/sign-in"}>
                  {user ? "Go to workspaces" : "Sign in to your workspace"}
                </Link>
              </Button>
            </div>

            {/* Decorative product preview */}
            <div className="relative mx-auto mt-16 max-w-5xl overflow-hidden rounded-2xl border border-border bg-card text-left shadow-lg">
              <div className="flex h-11 items-center gap-2 border-b border-border bg-surface-subtle px-4">
                <span className="size-2.5 rounded-full bg-[#FCA5A5]" />
                <span className="size-2.5 rounded-full bg-[#FCD34D]" />
                <span className="size-2.5 rounded-full bg-[#86EFAC]" />
                <span className="ml-3 h-6 w-44 rounded-md border border-border bg-card px-2 text-xs leading-6 text-muted-foreground">
                  Product discovery
                </span>
                <div className="ml-auto flex -space-x-1.5">
                  <span className="flex size-6 items-center justify-center rounded-full bg-[#2563EB] text-[10px] font-semibold text-white ring-2 ring-card">
                    AL
                  </span>
                  <span className="flex size-6 items-center justify-center rounded-full bg-[#E11D48] text-[10px] font-semibold text-white ring-2 ring-card">
                    MK
                  </span>
                  <span className="flex size-6 items-center justify-center rounded-full bg-[#16A34A] text-[10px] font-semibold text-white ring-2 ring-card">
                    JT
                  </span>
                </div>
              </div>
              <div className="relative h-[320px] overflow-hidden bg-canvas sm:h-[400px]">
                <div className="absolute inset-0 forma-dot-grid opacity-60" />
                <div className="absolute left-[6%] top-[14%] w-40 -rotate-2 rounded-md border border-[#F59E0B]/40 bg-[#FEF3C7] p-3 text-sm leading-snug text-[#422006] shadow-sm sm:w-48">
                  Users forget where they left off. Make resuming obvious.
                </div>
                <div className="absolute left-[34%] top-[10%] h-20 w-36 rounded-lg border-2 border-[#1F2937] bg-white shadow-sm sm:w-44" />
                <div className="absolute left-[34%] top-[10%] flex h-20 w-36 items-center justify-center text-xs font-medium text-muted-foreground sm:w-44">
                  Landing page
                </div>
                <div className="absolute left-[63%] top-[18%] flex h-20 w-36 items-center justify-center rounded-full border-2 border-[#4F46E5] bg-[#EEF2FF] text-xs font-medium text-[#4338CA] shadow-sm">
                  Onboarding flow
                </div>
                <svg className="absolute inset-0 size-full" aria-hidden="true">
                  <path d="M 195 95 C 240 95, 250 125, 300 125" stroke="#1F2937" strokeWidth="2" fill="none" />
                  <path d="M 465 125 L 520 135" stroke="#1F2937" strokeWidth="2" fill="none" />
                  <circle cx="520" cy="135" r="4" fill="#1F2937" />
                </svg>
                <div className="absolute left-[12%] top-[58%] h-14 w-36 rotate-1 rounded-lg border border-[#E4E4E7] bg-white shadow-sm sm:left-[16%]" />
                <div className="absolute left-[13%] top-[62%] text-xs font-medium text-foreground">
                  Drag to organise
                </div>
                <div className="absolute left-[50%] top-[58%] w-44 rotate-2 rounded-md border border-[#F59E0B]/40 bg-[#FEF9C3] p-3 text-sm leading-snug text-[#422006] shadow-sm">
                  Ship the shared canvas first. Polish comes from real sessions.
                </div>
                <div className="absolute left-[33%] top-[57%] flex items-center gap-1.5">
                  <MousePointer2 className="size-4 fill-[#E11D48] text-[#E11D48]" />
                  <span className="rounded-full bg-[#E11D48] px-2 py-0.5 text-[10px] font-semibold text-white">
                    Maya
                  </span>
                </div>
                <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-card p-1.5 shadow-md">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <MousePointerClick className="size-4" />
                  </span>
                  <span className="flex size-8 items-center justify-center rounded-lg text-muted-foreground">
                    <Shapes className="size-4" />
                  </span>
                  <span className="flex size-8 items-center justify-center rounded-lg text-muted-foreground">
                    <StickyNote className="size-4" />
                  </span>
                  <span className="flex size-8 items-center justify-center rounded-lg text-muted-foreground">
                    <PenLine className="size-4" />
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-6xl gap-4 px-4 pb-24 sm:grid-cols-3 sm:px-6">
          {[
            {
              icon: Users,
              title: "Truly multiplayer",
              body: "Objects, edits and cursors sync in milliseconds through a CRDT document: no refresh, no conflicts, no lost work.",
            },
            {
              icon: Shapes,
              title: "A focused toolkit",
              body: "Shapes, stickies, text, connectors and freehand drawing. Everything you need to think visually, nothing you don't.",
            },
            {
              icon: Zap,
              title: "Safe by design",
              body: "Server-side sessions, explicit board sharing and role-based access, checked on every request and every WebSocket.",
            },
          ].map((feature) => (
            <div
              key={feature.title}
              className="rounded-xl border border-border bg-card p-6 shadow-xs"
            >
              <span className="mb-4 inline-flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
                <feature.icon className="size-[18px]" />
              </span>
              <h2 className="text-[15px] font-semibold text-foreground">{feature.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{feature.body}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <span>Forma: collaborative infinite canvas</span>
          <span>Built with Next.js, Yjs, Hocuspocus and PostgreSQL</span>
        </div>
      </footer>
    </div>
  );
}
