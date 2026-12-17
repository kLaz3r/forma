"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, RefreshCw, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import type {
  InvitationCreatedDto,
  InvitationDto,
  InvitationStatus,
  WorkspaceDto,
  WorkspaceMemberDto,
} from "@forma/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Avatar, Badge, Spinner } from "@/components/ui/primitives";
import { ApiClientError, apiFetch, errorMessage } from "@/lib/api-client";

const ROLE_LABEL = { owner: "Owner", member: "Member" } as const;

const INVITATION_STATUS_LABEL: Record<InvitationStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  revoked: "Revoked",
  expired: "Expired",
};

const INVITATION_STATUS_VARIANT: Record<
  InvitationStatus,
  "neutral" | "primary" | "success" | "warning" | "destructive" | "outline"
> = {
  pending: "primary",
  accepted: "success",
  rejected: "destructive",
  revoked: "neutral",
  expired: "warning",
};

export function WorkspaceMembersDialog({
  open,
  onOpenChange,
  workspace,
  currentUserId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspace: WorkspaceDto;
  currentUserId: string;
}) {
  const router = useRouter();
  const canManage = workspace.role === "owner";
  const [members, setMembers] = React.useState<WorkspaceMemberDto[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [email, setEmail] = React.useState("");
  const [inviteBusy, setInviteBusy] = React.useState(false);
  const [inviteError, setInviteError] = React.useState<string | null>(null);
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null);
  const [invitations, setInvitations] = React.useState<InvitationDto[]>([]);
  const [invitationsLoading, setInvitationsLoading] = React.useState(false);
  const [busyInvitationId, setBusyInvitationId] = React.useState<string | null>(null);
  const [inviteUrls, setInviteUrls] = React.useState<Record<string, string>>({});

  const loadMembers = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await apiFetch<{ data: WorkspaceMemberDto[] }>(
        `/api/workspaces/${workspace.id}/members`,
      );
      setMembers(response.data);
    } catch (error) {
      setLoadError(errorMessage(error, "Could not load the workspace members."));
    } finally {
      setLoading(false);
    }
  }, [workspace.id]);

  const loadInvitations = React.useCallback(async () => {
    if (!canManage) return;
    setInvitationsLoading(true);
    try {
      const response = await apiFetch<{ data: InvitationDto[] }>(
        `/api/workspaces/${workspace.id}/invitations`,
      );
      setInvitations(response.data);
    } catch {
      setInvitations([]);
    } finally {
      setInvitationsLoading(false);
    }
  }, [workspace.id, canManage]);

  React.useEffect(() => {
    if (!open) return;
    setInviteError(null);
    setEmail("");
    setInviteUrls({});
    void loadMembers();
    void loadInvitations();
  }, [open, loadMembers, loadInvitations]);

  async function handleInvite(event: React.FormEvent) {
    event.preventDefault();
    if (inviteBusy) return;
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setInviteError("Enter a valid email address.");
      return;
    }
    setInviteBusy(true);
    setInviteError(null);
    try {
      try {
        const response = await apiFetch<{ data: WorkspaceMemberDto }>(
          `/api/workspaces/${workspace.id}/members`,
          { method: "POST", json: { email: trimmed } },
        );
        toast.success(`${response.data.name} can now see and create boards in this workspace.`);
        setEmail("");
        await loadMembers();
        router.refresh();
        return;
      } catch (error) {
        if (!(error instanceof ApiClientError) || error.status !== 404) throw error;
      }
      const created = await apiFetch<{ data: InvitationCreatedDto }>(
        `/api/workspaces/${workspace.id}/invitations`,
        { method: "POST", json: { email: trimmed } },
      );
      setInviteUrls((current) => ({
        ...current,
        [created.data.id]: created.data.inviteUrl,
      }));
      setInvitations((current) => [created.data, ...current]);
      toast.success(
        created.data.emailStatus === "failed"
          ? `Invitation created for ${trimmed}, but the email could not be sent.`
          : `Invitation email sent to ${trimmed}.`,
      );
      setEmail("");
      await loadInvitations();
    } catch (error) {
      setInviteError(errorMessage(error, "Could not add that person."));
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleResendInvitation(invitation: InvitationDto) {
    setBusyInvitationId(invitation.id);
    try {
      const response = await apiFetch<{ data: InvitationCreatedDto }>(
        `/api/invitations/${invitation.id}/resend`,
        { method: "POST", json: {} },
      );
      setInviteUrls((current) => ({
        ...current,
        [invitation.id]: response.data.inviteUrl,
      }));
      toast.success(`Invitation resent to ${invitation.email}.`);
      await loadInvitations();
    } catch (error) {
      toast.error(errorMessage(error, "Could not resend that invitation."));
    } finally {
      setBusyInvitationId(null);
    }
  }

  async function handleRevokeInvitation(invitation: InvitationDto) {
    setBusyInvitationId(invitation.id);
    try {
      await apiFetch(`/api/invitations/${invitation.id}`, { method: "DELETE" });
      toast.success("Invitation revoked");
      await loadInvitations();
    } catch (error) {
      toast.error(errorMessage(error, "Could not revoke that invitation."));
    } finally {
      setBusyInvitationId(null);
    }
  }

  async function handleCopyInvitationUrl(invitation: InvitationDto) {
    const url = inviteUrls[invitation.id];
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Invitation link copied to clipboard.");
    } catch {
      toast.error("Couldn't copy the link.");
    }
  }

  async function handleRemove(member: WorkspaceMemberDto) {
    setBusyUserId(member.userId);
    try {
      await apiFetch(`/api/workspaces/${workspace.id}/members/${member.userId}`, {
        method: "DELETE",
      });
      toast.success(`Removed ${member.name} from this workspace.`);
      await loadMembers();
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error, "Could not remove that member."));
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="workspace-members-dialog">
        <DialogHeader>
          <DialogTitle>Members of “{workspace.name}”</DialogTitle>
          <DialogDescription>
            Workspace members can see this workspace and create boards in it. Access to individual
            boards is still managed from each board&apos;s Share dialog.
          </DialogDescription>
        </DialogHeader>

        {canManage ? (
          <form onSubmit={handleInvite} className="space-y-2" noValidate>
            <Label htmlFor="workspace-invite-email">Add a member by email</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="workspace-invite-email"
                type="email"
                placeholder="teammate@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (inviteError) setInviteError(null);
                }}
                className="flex-1"
                autoComplete="off"
                data-testid="workspace-invite-email"
              />
              <Button type="submit" disabled={inviteBusy} data-testid="workspace-invite-submit">
                {inviteBusy ? <Spinner /> : <UserPlus />} Add member
              </Button>
            </div>
            {inviteError ? (
              <p
                role="alert"
                className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive"
              >
                {inviteError}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                If they don&apos;t have a Forma account yet, we&apos;ll email them an invitation
                link. They will not automatically see existing boards until a board owner shares
                them.
              </p>
            )}
          </form>
        ) : (
          <p className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            Only the workspace owner can add or remove members.
          </p>
        )}

        {canManage && (invitations.length > 0 || invitationsLoading) ? (
          <div
            className="space-y-2 rounded-xl border border-border p-3"
            data-testid="workspace-invitations-list"
          >
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              Invitations
              {invitationsLoading ? <Spinner className="size-3.5" /> : null}
            </div>
            {invitations.length === 0 ? (
              <p className="text-xs text-muted-foreground">No invitations sent yet.</p>
            ) : (
              <ul className="scrollbar-thin max-h-48 space-y-1.5 overflow-y-auto">
                {invitations.map((invitation) => {
                  const busy = busyInvitationId === invitation.id;
                  const canResend =
                    invitation.status === "pending" || invitation.status === "expired";
                  const inviteUrl = inviteUrls[invitation.id];
                  return (
                    <li
                      key={invitation.id}
                      data-testid="invitation-item"
                      className="flex items-center gap-2 rounded-lg border border-border bg-surface-subtle px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-foreground">
                          {invitation.email}
                        </p>
                        <p className="truncate text-muted-foreground">
                          {invitation.status === "pending"
                            ? `expires ${new Date(invitation.expiresAt).toLocaleDateString()}`
                            : invitation.status === "accepted"
                              ? `accepted${invitation.respondedAt ? ` ${new Date(invitation.respondedAt).toLocaleDateString()}` : ""}`
                              : invitation.status === "rejected"
                                ? "declined"
                                : invitation.status === "revoked"
                                  ? "revoked"
                                  : "expired"}
                        </p>
                      </div>
                      <Badge
                        variant={INVITATION_STATUS_VARIANT[invitation.status]}
                        data-testid="invitation-status"
                      >
                        {INVITATION_STATUS_LABEL[invitation.status]}
                      </Badge>
                      {inviteUrl ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Copy invitation link"
                          onClick={() => void handleCopyInvitationUrl(invitation)}
                        >
                          <Copy />
                        </Button>
                      ) : null}
                      {canResend ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Resend invitation"
                          data-testid="resend-invitation"
                          disabled={busy}
                          onClick={() => void handleResendInvitation(invitation)}
                        >
                          {busy ? <Spinner /> : <RefreshCw />}
                        </Button>
                      ) : null}
                      {invitation.status === "pending" ? (
                        <Button
                          type="button"
                          variant="destructive-ghost"
                          size="icon-sm"
                          aria-label="Revoke invitation"
                          data-testid="revoke-invitation"
                          disabled={busy}
                          onClick={() => void handleRevokeInvitation(invitation)}
                        >
                          {busy ? <Spinner /> : <Trash2 />}
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : null}

        <div className="rounded-xl border border-border">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
            <Users className="size-3.5" /> People in this workspace
            {loading ? <Spinner className="size-3.5" /> : null}
          </div>
          {loadError ? (
            <div className="space-y-2 px-3 py-4 text-sm">
              <p className="text-destructive">{loadError}</p>
              <Button variant="outline" size="sm" onClick={() => void loadMembers()}>
                Try again
              </Button>
            </div>
          ) : members.length === 0 && !loading ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">No members yet.</p>
          ) : (
            <ul
              className="scrollbar-thin max-h-72 divide-y divide-border overflow-y-auto"
              data-testid="workspace-members-list"
            >
              {members.map((member) => {
                const locked = member.implicit === true || member.role === "owner";
                const isSelf = member.userId === currentUserId;
                const busy = busyUserId === member.userId;
                return (
                  <li key={member.userId} className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar
                      name={member.name}
                      src={member.avatarUrl}
                      seed={member.userId}
                      size="md"
                      className="ring-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-medium text-foreground">
                        <span className="truncate">{member.name}</span>
                        {isSelf ? (
                          <span className="text-xs font-normal text-muted-foreground">(you)</span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                    </div>
                    {canManage && !locked ? (
                      <Button
                        variant="destructive-ghost"
                        size="icon-sm"
                        aria-label={`Remove ${member.name}`}
                        disabled={busy}
                        onClick={() => void handleRemove(member)}
                        data-testid="workspace-remove-member"
                      >
                        {busy ? <Spinner /> : <Trash2 />}
                      </Button>
                    ) : (
                      <Badge variant={member.role === "owner" ? "primary" : "outline"}>
                        {ROLE_LABEL[member.role]}
                      </Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          {canManage
            ? "Changes apply immediately. Removing someone from the workspace does not remove boards they were explicitly invited to."
            : "Ask the workspace owner if you need to add someone to this workspace."}
        </p>
      </DialogContent>
    </Dialog>
  );
}
