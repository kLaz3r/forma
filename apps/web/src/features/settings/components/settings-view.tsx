"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, MailCheck, MailWarning, ShieldAlert, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import type { UserDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Avatar, Badge, Spinner } from "@/components/ui/primitives";
import { authClient, deleteAccount } from "@/lib/auth-client";

function SettingsCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-xs sm:p-6">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
          {icon}
        </span>
        <div>
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function SettingsView({ user }: { user: UserDto }) {
  const router = useRouter();
  const [name, setName] = React.useState(user.name);
  const [avatarUrl, setAvatarUrl] = React.useState(user.avatarUrl ?? "");
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [profileBusy, setProfileBusy] = React.useState(false);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = React.useState(false);

  const [verifyBusy, setVerifyBusy] = React.useState(false);
  const [verifyMessage, setVerifyMessage] = React.useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deletePassword, setDeletePassword] = React.useState("");
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);

  async function resendVerification() {
    if (verifyBusy) return;
    setVerifyBusy(true);
    setVerifyMessage(null);
    try {
      const result = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL: "/settings",
      });
      if (result.error) {
        setVerifyMessage(result.error.message ?? "Could not send the verification email.");
        return;
      }
      setVerifyMessage("Verification email sent. Check your inbox.");
    } catch {
      setVerifyMessage("We couldn't reach the server. Try again shortly.");
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleDeleteAccount(event: React.FormEvent) {
    event.preventDefault();
    if (deleteBusy) return;
    setDeleteError(null);
    if (deleteConfirm.trim().toUpperCase() !== "DELETE") {
      setDeleteError("Type DELETE to confirm account deletion.");
      return;
    }
    setDeleteBusy(true);
    try {
      const result = await deleteAccount(deletePassword);
      if (result.error) {
        const message = result.error.message ?? "";
        setDeleteError(
          message.toLowerCase().includes("password")
            ? "Your password is incorrect."
            : message || "Could not delete your account.",
        );
        return;
      }
      toast.success("Your account has been deleted.");
      router.push("/");
      router.refresh();
    } catch {
      setDeleteError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (profileBusy) return;
    const trimmedName = name.trim();
    const trimmedAvatar = avatarUrl.trim();
    setProfileError(null);
    if (trimmedName.length < 2) {
      setProfileError("Please enter a name of at least 2 characters.");
      return;
    }
    if (trimmedName.length > 60) {
      setProfileError("Name must be at most 60 characters.");
      return;
    }
    if (trimmedAvatar.length > 0) {
      try {
        const url = new URL(trimmedAvatar);
        if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("protocol");
        if (trimmedAvatar.length > 512) throw new Error("length");
      } catch {
        setProfileError("Avatar URL must be a valid http(s) URL up to 512 characters.");
        return;
      }
    }
    setProfileBusy(true);
    try {
      const result = await authClient.updateUser({
        name: trimmedName,
        image: trimmedAvatar.length > 0 ? trimmedAvatar : null,
      });
      if (result.error) {
        setProfileError(result.error.message ?? "Could not save your profile.");
        return;
      }
      toast.success("Profile updated");
      router.refresh();
    } catch {
      setProfileError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setProfileBusy(false);
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    if (passwordBusy) return;
    setPasswordError(null);
    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword.length > 128) {
      setPasswordError("New password must be at most 128 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (result.error) {
        const message = result.error.message ?? "";
        setPasswordError(
          message.toLowerCase().includes("invalid password")
            ? "Your current password is incorrect."
            : message || "Could not change your password.",
        );
        return;
      }
      toast.success("Password changed");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setPasswordError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Account settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your profile and password. Signed in as{" "}
          <span className="font-medium text-foreground">{user.email}</span>.
        </p>
      </div>

      <SettingsCard
        icon={<UserRound className="size-[18px]" />}
        title="Profile"
        description="This name and avatar appear on your cursors and presence indicators."
      >
        <form onSubmit={(event) => void saveProfile(event)} className="space-y-4" noValidate>
          {profileError ? (
            <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
              {profileError}
            </p>
          ) : null}
          <div className="flex items-center gap-4">
            <Avatar name={name || user.name} src={avatarUrl.trim() || null} seed={user.id} size="lg" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="settings-name">Full name</Label>
              <Input
                id="settings-name"
                value={name}
                maxLength={60}
                autoComplete="name"
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="settings-avatar">Avatar URL</Label>
            <Input
              id="settings-avatar"
              type="url"
              value={avatarUrl}
              placeholder="https://example.com/avatar.png"
              autoComplete="off"
              onChange={(event) => setAvatarUrl(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Optional. Leave empty to use your initials.
            </p>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={profileBusy}>
              {profileBusy ? <Spinner /> : null} Save profile
            </Button>
          </div>
        </form>
      </SettingsCard>

      <SettingsCard
        icon={
          user.emailVerified ? (
            <MailCheck className="size-[18px]" />
          ) : (
            <MailWarning className="size-[18px]" />
          )
        }
        title="Email verification"
        description="Verified accounts receive password resets and invitations reliably."
      >
        <div className="flex flex-wrap items-center gap-3" data-testid="email-verification-status">
          {user.emailVerified ? (
            <Badge variant="success">Email verified</Badge>
          ) : (
            <Badge variant="warning">Not verified yet</Badge>
          )}
          <span className="text-sm text-muted-foreground">{user.email}</span>
          {!user.emailVerified ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={verifyBusy}
              onClick={() => void resendVerification()}
            >
              {verifyBusy ? <Spinner /> : null} Resend verification email
            </Button>
          ) : null}
        </div>
        {verifyMessage ? (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            {verifyMessage}
          </p>
        ) : null}
      </SettingsCard>

      <SettingsCard
        icon={<KeyRound className="size-[18px]" />}
        title="Password"
        description="Changing your password signs out your other sessions."
      >
        <form onSubmit={(event) => void savePassword(event)} className="space-y-4" noValidate>
          {passwordError ? (
            <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
              {passwordError}
            </p>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="settings-current-password">Current password</Label>
            <Input
              id="settings-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-new-password">New password</Label>
              <Input
                id="settings-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="settings-confirm-password">Confirm new password</Label>
              <Input
                id="settings-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={passwordBusy}>
              {passwordBusy ? <Spinner /> : null} Change password
            </Button>
          </div>
        </form>
      </SettingsCard>

      <SettingsCard
        icon={<ShieldAlert className="size-[18px]" />}
        title="Delete account"
        description="Permanently delete your account, workspaces you own, and your saved components."
      >
        {!deleteOpen ? (
          <div className="flex justify-end">
            <Button
              type="button"
              variant="destructive-ghost"
              onClick={() => setDeleteOpen(true)}
              data-testid="open-delete-account"
            >
              <Trash2 /> Delete account…
            </Button>
          </div>
        ) : (
          <form
            onSubmit={(event) => void handleDeleteAccount(event)}
            className="space-y-4"
            noValidate
            data-testid="delete-account-form"
          >
            <p className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
              This cannot be undone. Boards you own are deleted for everyone; boards you created
              in other people&apos;s workspaces are transferred to their workspace owner.
            </p>
            {deleteError ? (
              <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
                {deleteError}
              </p>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="delete-account-password">Confirm your password</Label>
              <Input
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
                placeholder="Required for password accounts"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="delete-account-confirm">Type DELETE to confirm</Label>
              <Input
                id="delete-account-confirm"
                value={deleteConfirm}
                onChange={(event) => setDeleteConfirm(event.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setDeleteOpen(false);
                  setDeleteError(null);
                  setDeletePassword("");
                  setDeleteConfirm("");
                }}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={deleteBusy}>
                {deleteBusy ? <Spinner /> : <Trash2 />} Delete my account
              </Button>
            </div>
          </form>
        )}
      </SettingsCard>
    </div>
  );
}
