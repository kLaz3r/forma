import Link from "next/link";
import {
  ArrowRight,
  Check,
  CloudOff,
  History,
  Link2,
  Lock,
  MousePointer2,
  MousePointerClick,
  PenLine,
  Shapes,
  StickyNote,
  Users,
  Zap,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Badge, FormaWordmark } from "@/components/ui/primitives";
import { getServerSessionUser } from "@/lib/server/auth";

const FEATURES = [
  {
    icon: Users,
    title: "Truly multiplayer",
    body: "Objects, edits and cursors sync in milliseconds through a CRDT document: no refresh, no conflicts, no lost work.",
    accent: "from-indigo-500/15 to-violet-500/5",
  },
  {
    icon: Shapes,
    title: "A focused toolkit",
    body: "Shapes, stickies, text, connectors and freehand drawing. Everything you need to think visually, nothing you don't.",
    accent: "from-amber-500/15 to-orange-500/5",
  },
  {
    icon: Link2,
    title: "Share without friction",
    body: "Invite teammates by email, send a guest link, or let someone start their own board in seconds — no account required.",
    accent: "from-emerald-500/15 to-teal-500/5",
  },
  {
    icon: History,
    title: "A safety net for ideas",
    body: "Automatic snapshots let you browse and restore earlier versions of any board without interrupting collaborators.",
    accent: "from-sky-500/15 to-blue-500/5",
  },
  {
    icon: CloudOff,
    title: "Graceful offline mode",
    body: "The latest board stays cached locally, so you can keep sketching on a flaky connection and sync back when you're ready.",
    accent: "from-rose-500/15 to-pink-500/5",
  },
  {
    icon: Lock,
    title: "Safe by design",
    body: "Server-side sessions, explicit board sharing and role-based access, checked on every request and every WebSocket.",
    accent: "from-slate-500/15 to-zinc-500/5",
  },
];

const TEMPLATES = [
  { id: "brainstorm", title: "Brainstorm", detail: "Sticky-note storm", icon: StickyNote, tone: "bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" },
  { id: "kanban", title: "Kanban", detail: "Flow of work", icon: Shapes, tone: "bg-indigo-50 text-indigo-900 dark:bg-indigo-500/10 dark:text-indigo-200" },
  { id: "retro", title: "Retro", detail: "What went well", icon: Zap, tone: "bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200" },
  { id: "flow", title: "Flowchart", detail: "Steps and decisions", icon: PenLine, tone: "bg-rose-50 text-rose-900 dark:bg-rose-500/10 dark:text-rose-200" },
];

const STEPS = [
  {
    number: "01",
    title: "Open a board",
    body: "Sign up in seconds, join with a link, or start a guest board straight from this page.",
  },
  {
    number: "02",
    title: "Think in the open",
    body: "Sketch shapes, drop sticky notes and connect ideas while everyone sees changes live.",
  },
  {
    number: "03",
    title: "Share the moment",
    body: "Invite by email or send a guest link. Everyone arrives with the right permissions.",
  },
];

export default async function LandingPage() {
  const user = await getServerSessionUser();
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className="sticky top-0 z-panel border-b border-border/70 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <FormaWordmark />
          <nav className="hidden items-center gap-1 rounded-full border border-border/70 bg-card/70 p-1 text-xs font-medium text-muted-foreground shadow-xs md:flex">
            <a href="#features" className="rounded-full px-3 py-1.5 transition-colors hover:bg-surface-muted hover:text-foreground">
              Features
            </a>
            <a href="#how-it-works" className="rounded-full px-3 py-1.5 transition-colors hover:bg-surface-muted hover:text-foreground">
              How it works
            </a>
            <a href="#templates" className="rounded-full px-3 py-1.5 transition-colors hover:bg-surface-muted hover:text-foreground">
              Templates
            </a>
          </nav>
          <nav className="flex items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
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
          <div className="pointer-events-none absolute inset-0 forma-dot-grid opacity-[0.4] [mask-image:radial-gradient(ellipse_at_center,black,transparent_74%)]" />
          <div className="pointer-events-none absolute -top-48 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
          <div className="pointer-events-none absolute -left-32 top-64 h-80 w-80 rounded-full bg-rose-400/10 blur-3xl" />
          <div className="pointer-events-none absolute -right-24 top-48 h-72 w-72 rounded-full bg-amber-400/10 blur-3xl" />

          <div className="relative mx-auto w-full max-w-6xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pt-24">
            <Badge variant="primary" className="mb-5 px-3 py-1 text-xs shadow-xs">
              <span className="relative mr-0.5 flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/60 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-primary" />
              </span>
              Real-time collaborative whiteboard
            </Badge>
            <h1 className="mx-auto max-w-4xl text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-6xl lg:text-[4.25rem] lg:leading-[1.05]">
              Think together on an{" "}
              <span className="forma-gradient-text">infinite canvas.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
              Forma is a calm, fast visual workspace for brainstorming, sketching flows and
              mapping ideas — with live cursors, presence and effortless sharing.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="w-full shadow-lg shadow-primary/20 transition-transform hover:-translate-y-0.5 sm:w-auto">
                <Link href={user ? "/dashboard" : "/sign-up"}>
                  {user ? "Open dashboard" : "Start sketching for free"} <ArrowRight />
                </Link>
              </Button>
              {!user ? (
                <Button asChild variant="outline" size="lg" className="w-full bg-card/80 backdrop-blur transition-transform hover:-translate-y-0.5 sm:w-auto">
                  <Link href="/guest/new">
                    <MousePointerClick /> Start a board as guest
                  </Link>
                </Button>
              ) : null}
              <Button asChild variant="ghost" size="lg" className="w-full transition-colors sm:w-auto">
                <Link href={user ? "/dashboard" : "/sign-in"}>
                  {user ? "Go to workspaces" : "Sign in to your workspace"}
                </Link>
              </Button>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
              {[
                "No account needed for guests",
                "Live cursors & presence",
                "Offline-ready",
              ].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-success-soft text-success">
                    <Check className="size-3" />
                  </span>
                  {item}
                </span>
              ))}
            </div>

            {/* Decorative product preview */}
            <div className="relative mx-auto mt-14 max-w-5xl">
              <div className="pointer-events-none absolute -inset-x-8 -top-6 bottom-8 rounded-[2rem] bg-gradient-to-r from-indigo-500/15 via-fuchsia-500/10 to-amber-400/15 blur-2xl" />
              <div className="relative overflow-hidden rounded-2xl border border-border bg-card text-left shadow-2xl shadow-zinc-950/10 transition-transform duration-500 hover:-translate-y-1 dark:shadow-black/40">
                <div className="flex h-11 items-center gap-2 border-b border-border bg-surface-subtle px-4">
                  <span className="size-2.5 rounded-full bg-[#FCA5A5]" />
                  <span className="size-2.5 rounded-full bg-[#FCD34D]" />
                  <span className="size-2.5 rounded-full bg-[#86EFAC]" />
                  <span className="ml-3 h-6 w-44 rounded-md border border-border bg-card px-2 text-xs leading-6 text-muted-foreground">
                    Product discovery
                  </span>
                  <span className="ml-auto hidden items-center gap-1.5 text-[11px] font-medium text-success sm:inline-flex">
                    <span className="size-1.5 rounded-full bg-success" /> Saved
                  </span>
                  <div className="ml-2 flex -space-x-1.5 sm:ml-3">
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
                <div className="relative h-[340px] overflow-hidden bg-canvas sm:h-[420px]">
                  <div className="absolute inset-0 forma-dot-grid opacity-60" />
                  <div className="pointer-events-none absolute -left-20 top-10 h-56 w-56 rounded-full bg-primary/10 blur-2xl" />
                  <div className="pointer-events-none absolute -right-10 bottom-0 h-64 w-64 rounded-full bg-rose-400/10 blur-2xl" />

                  <div className="forma-animate-float absolute left-[5%] top-[12%] w-40 -rotate-2 rounded-md border border-[#F59E0B]/40 bg-[#FEF3C7] p-3 text-sm leading-snug text-[#422006] shadow-sm sm:w-48">
                    Users forget where they left off. Make resuming obvious.
                  </div>

                  <div className="forma-animate-float-slow absolute left-[33%] top-[9%] h-20 w-36 sm:w-44">
                    <div className="relative flex h-full w-full items-center justify-center rounded-lg border-2 border-primary bg-card text-xs font-medium text-foreground shadow-md">
                      <span className="forma-pulse-ring pointer-events-none absolute inset-0 rounded-lg border-2 border-primary/50" />
                      Landing page
                      <span className="absolute -left-1 -top-1 size-2 rounded-sm border border-primary bg-card" />
                      <span className="absolute -right-1 -top-1 size-2 rounded-sm border border-primary bg-card" />
                      <span className="absolute -bottom-1 -left-1 size-2 rounded-sm border border-primary bg-card" />
                      <span className="absolute -bottom-1 -right-1 size-2 rounded-sm border border-primary bg-card" />
                    </div>
                  </div>

                  <div className="forma-animate-float absolute left-[64%] top-[17%] flex h-20 w-36 items-center justify-center rounded-full border-2 border-[#4F46E5] bg-[#EEF2FF] text-xs font-medium text-[#4338CA] shadow-sm [animation-delay:-3s] sm:w-40 dark:bg-indigo-500/15 dark:text-indigo-200">
                    Onboarding flow
                  </div>

                  <svg className="absolute inset-0 size-full" aria-hidden="true">
                    <path
                      d="M 195 95 C 240 95, 250 125, 300 125"
                      stroke="currentColor"
                      className="forma-dash-flow text-foreground/75"
                      strokeWidth="2"
                      strokeDasharray="6 6"
                      fill="none"
                    />
                    <path d="M 465 125 L 520 135" stroke="currentColor" className="text-foreground/75" strokeWidth="2" fill="none" />
                    <circle cx="520" cy="135" r="4" fill="currentColor" className="text-foreground/75" />
                  </svg>

                  <div className="forma-animate-float-slow absolute left-[12%] top-[57%] h-14 w-36 rotate-1 rounded-lg border border-border bg-card shadow-sm [animation-delay:-4s] sm:left-[16%]">
                    <div className="flex h-full items-center px-3 text-xs font-medium text-foreground">
                      Drag to organise
                    </div>
                  </div>
                  <div className="forma-animate-float absolute left-[50%] top-[57%] w-44 rotate-2 rounded-md border border-[#F59E0B]/40 bg-[#FEF9C3] p-3 text-sm leading-snug text-[#422006] shadow-sm [animation-delay:-1.5s]">
                    Ship the shared canvas first. Polish comes from real sessions.
                  </div>

                  <div className="forma-cursor-maya absolute left-[32%] top-[55%] z-10 flex items-center gap-1.5">
                    <MousePointer2 className="size-4 fill-[#E11D48] text-[#E11D48] drop-shadow-sm" />
                    <span className="rounded-full bg-[#E11D48] px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                      Maya
                    </span>
                  </div>
                  <div className="forma-cursor-jordan absolute left-[68%] top-[64%] z-10 flex items-center gap-1.5">
                    <MousePointer2 className="size-4 fill-[#2563EB] text-[#2563EB] drop-shadow-sm" />
                    <span className="rounded-full bg-[#2563EB] px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                      Jordan
                    </span>
                  </div>

                  <div className="absolute right-4 top-4 hidden items-center gap-2 rounded-full border border-border bg-card/90 px-3 py-1.5 text-[11px] font-medium text-muted-foreground shadow-sm backdrop-blur sm:flex">
                    <span className="relative flex size-1.5">
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-success/70" />
                      <span className="relative inline-flex size-1.5 rounded-full bg-success" />
                    </span>
                    3 people here
                  </div>

                  <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-card/95 p-1.5 shadow-md backdrop-blur">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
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
              <div className="pointer-events-none absolute -bottom-3 left-1/2 h-10 w-4/5 -translate-x-1/2 rounded-full bg-primary/10 blur-2xl" />
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <Badge variant="outline" className="mb-4">
              Built for thinking together
            </Badge>
            <h2 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Everything you need to think out loud.
            </h2>
            <p className="mt-3 text-balance text-sm leading-relaxed text-muted-foreground sm:text-base">
              Fast enough for a quick sketch, sturdy enough for a real working session with your
              whole team.
            </p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, index) => (
              <div
                key={feature.title}
                className="forma-rise group relative overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-md"
                style={{ animationDelay: `${index * 55}ms` }}
              >
                <div
                  className={`pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b ${feature.accent} opacity-0 transition-opacity duration-300 group-hover:opacity-100`}
                />
                <span className="relative mb-4 inline-flex size-10 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground transition-all duration-300 group-hover:scale-110 group-hover:bg-primary group-hover:text-primary-foreground">
                  <feature.icon className="size-[18px]" />
                </span>
                <h3 className="relative text-[15px] font-semibold text-foreground">
                  {feature.title}
                </h3>
                <p className="relative mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {feature.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="relative mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
          <div className="overflow-hidden rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
            <div className="mx-auto max-w-2xl text-center">
              <Badge variant="primary" className="mb-4">
                Zero to shared canvas
              </Badge>
              <h2 className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                From blank page to shared idea in seconds.
              </h2>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <div
                  key={step.number}
                  className="relative rounded-2xl border border-border/80 bg-surface-subtle p-5 transition-colors hover:border-primary/30"
                >
                  <div className="flex items-center gap-3">
                    <span className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground shadow-sm">
                      {step.number}
                    </span>
                    <h3 className="text-sm font-semibold text-foreground">{step.title}</h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                  {index < STEPS.length - 1 ? (
                    <ArrowRight className="absolute -right-2.5 top-1/2 hidden size-4 -translate-y-1/2 rounded-full bg-card p-0.5 text-subtle-foreground md:block" />
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="templates" className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <Badge variant="outline" className="mb-4">
                <Shapes className="size-3" /> Ready-made starting points
              </Badge>
              <h2 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Skip the blank canvas.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Start from a template and make it yours. Every one is fully editable, shareable
                and ready for live collaboration.
              </p>
            </div>
            {!user ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/guest/new">
                  Try one as a guest <ArrowRight />
                </Link>
              </Button>
            ) : (
              <Button asChild variant="outline" size="sm">
                <Link href="/dashboard">
                  Browse templates <ArrowRight />
                </Link>
              </Button>
            )}
          </div>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {TEMPLATES.map((template) => (
              <Link
                key={template.id}
                href={
                  user
                    ? `/dashboard?newBoard=${template.id}`
                    : `/guest/new?template=${template.id}`
                }
                className="group rounded-2xl border border-border bg-card p-5 shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-md"
              >
                <span className={`inline-flex size-10 items-center justify-center rounded-xl ${template.tone}`}>
                  <template.icon className="size-[18px]" />
                </span>
                <h3 className="mt-4 text-sm font-semibold text-foreground">{template.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{template.detail}</p>
                <div className="mt-4 flex items-center gap-1.5 text-[11px] font-medium text-primary opacity-70 transition-opacity group-hover:opacity-100">
                  {user ? "Create from template" : "Use this template"} <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary-soft via-card to-card px-6 py-12 text-center shadow-sm sm:px-12 sm:py-16">
            <div className="pointer-events-none absolute inset-0 forma-dot-grid opacity-30 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
            <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-primary/15 blur-3xl" />
            <div className="relative">
              <Badge variant="primary" className="mb-4">
                Ready when you are
              </Badge>
              <h2 className="mx-auto max-w-2xl text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Bring your next idea to life together.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-balance text-sm leading-relaxed text-muted-foreground sm:text-base">
                Start with a blank board, invite a teammate, and see how much faster ideas move
                when everyone is on the same canvas.
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button asChild size="lg" className="w-full shadow-lg shadow-primary/20 transition-transform hover:-translate-y-0.5 sm:w-auto">
                  <Link href={user ? "/dashboard" : "/sign-up"}>
                    {user ? "Open dashboard" : "Create your free account"} <ArrowRight />
                  </Link>
                </Button>
                {!user ? (
                  <Button asChild variant="outline" size="lg" className="w-full bg-card/80 backdrop-blur transition-transform hover:-translate-y-0.5 sm:w-auto">
                    <Link href="/guest/new">Start a board as guest</Link>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <div className="flex flex-col items-center gap-2 sm:items-start">
            <FormaWordmark />
            <span>Forma: collaborative infinite canvas</span>
          </div>
          <div className="flex flex-col items-center gap-2 sm:items-end">
            <div className="flex items-center gap-4">
              <a href="#features" className="transition-colors hover:text-foreground">Features</a>
              <a href="#how-it-works" className="transition-colors hover:text-foreground">How it works</a>
              <a href="#templates" className="transition-colors hover:text-foreground">Templates</a>
            </div>
            <span>Built with Next.js, Yjs, Hocuspocus and PostgreSQL</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
