"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Spinner } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";

function Notice({
  tone,
  children,
}: {
  tone: "error" | "success";
  children: React.ReactNode;
}) {
  const Icon = tone === "error" ? AlertCircle : CheckCircle2;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "error"
          ? "flex items-start gap-2.5 rounded-lg border border-destructive/20 bg-destructive-soft px-3 py-2.5 text-sm text-destructive"
          : "flex items-start gap-2.5 rounded-lg border border-success/20 bg-success-soft px-3 py-2.5 text-sm text-success"
      }
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span className="leading-snug">{children}</span>
    </div>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Enter a valid email address.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await authClient.requestPasswordReset({
        email: trimmed,
        redirectTo: "/reset-password",
      });
      if (result.error) {
        setError(result.error.message ?? "Could not send the reset email.");
        return;
      }
      setSent(true);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <span className="mb-4 inline-flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
        <KeyRound className="size-5" />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Forgot your password?</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Enter your account email and we&apos;ll send you a secure link to choose a new password.
      </p>
      {sent ? (
        <div className="mt-6 space-y-4">
          <Notice tone="success">
            If an account exists for {email.trim()}, a password reset link is on its way. Check
            your inbox (and spam folder) — the link is valid for one hour.
          </Notice>
          <Link
            href="/sign-in"
            className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={(event) => void onSubmit(event)} className="mt-7 space-y-4" noValidate>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="space-y-1.5">
            <Label htmlFor="forgot-password-email">Email</Label>
            <Input
              id="forgot-password-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError(null);
              }}
              required
            />
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={submitting}>
            {submitting ? <Spinner /> : <Mail />}
            {submitting ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
      {!sent ? (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Remembered it?{" "}
          <Link href="/sign-in" className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      ) : null}
    </div>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (!token) {
      setError("This reset link is missing its token. Request a new password reset email.");
      return;
    }
    if (password.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    if (password.length > 128) {
      setError("New password must be at most 128 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        setError(
          result.error.message ?? "This reset link is invalid or has expired. Request a new one.",
        );
        return;
      }
      setDone(true);
      setTimeout(() => router.push("/sign-in"), 1_500);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <span className="mb-4 inline-flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
        <KeyRound className="size-5" />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Choose a new password</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Pick a password of at least 8 characters. All other sessions will stay signed in only if
        you keep using them — resetting revokes old reset links.
      </p>
      {done ? (
        <div className="mt-6 space-y-4">
          <Notice tone="success">
            Your password has been reset. Redirecting you to sign in…
          </Notice>
          <Link
            href="/sign-in"
            className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Go to sign in now
          </Link>
        </div>
      ) : (
        <form onSubmit={(event) => void onSubmit(event)} className="mt-7 space-y-4" noValidate>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="space-y-1.5">
            <Label htmlFor="reset-new-password">New password</Label>
            <Input
              id="reset-new-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError(null);
              }}
              minLength={8}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reset-confirm-password">Confirm new password</Label>
            <Input
              id="reset-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => {
                setConfirm(event.target.value);
                if (error) setError(null);
              }}
              required
            />
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={submitting}>
            {submitting ? <Spinner /> : <ArrowRight />}
            {submitting ? "Saving…" : "Reset password"}
          </Button>
        </form>
      )}
    </div>
  );
}

export function VerifyEmailStatus({ token }: { token: string }) {
  const [state, setState] = React.useState<"pending" | "success" | "error">("pending");
  const [message, setMessage] = React.useState("Verifying your email address…");
  const verifiedRef = React.useRef(false);

  React.useEffect(() => {
    if (verifiedRef.current) return;
    verifiedRef.current = true;
    if (!token) {
      setState("error");
      setMessage("This verification link is missing its token.");
      return;
    }
    void (async () => {
      try {
        const result = await authClient.verifyEmail({ query: { token } });
        if (result.error) {
          setState("error");
          setMessage(result.error.message ?? "This verification link is invalid or has expired.");
          return;
        }
        setState("success");
        setMessage("Your email address is verified. You're all set!");
      } catch {
        setState("error");
        setMessage("We couldn't reach the server. Try opening the link again in a moment.");
      }
    })();
  }, [token]);

  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="forma-rise w-full max-w-md rounded-2xl border border-border bg-card p-7 text-center shadow-lg">
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
          {state === "success" ? (
            <CheckCircle2 className="size-6" />
          ) : state === "error" ? (
            <AlertCircle className="size-6" />
          ) : (
            <Spinner className="size-6" />
          )}
        </span>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {state === "success"
            ? "Email verified"
            : state === "error"
              ? "Verification failed"
              : "Verifying email"}
        </h1>
        <p role={state === "error" ? "alert" : "status"} className="mt-2 text-sm text-muted-foreground">
          {message}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Go to dashboard
          </Link>
          {state === "error" ? (
            <Link
              href="/settings"
              className="inline-flex h-9 items-center rounded-lg border border-border px-4 text-sm font-medium"
            >
              Resend from settings
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
