"use client";

import * as React from "react";
import { Link2, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import type { BoardDto, BoardMemberDto, BoardRole, InvitableBoardRole } from "@forma/shared";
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
import { apiFetch, errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const ROLE_DESCRIPTION: Record<BoardRole, string> = {
  owner: "Full access — can invite people, change roles and delete the board.",
  editor: "Can create, edit and arrange everything on the canvas.",
  viewer: "Can open the board and see live changes, but cannot edit.",
};

const ROLE_LABEL: Record<BoardRole, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

function RoleSelect({
  value,
  onChange,
  disabled,
  label,
}: {
  value: BoardRole;
  onChange: (role: BoardRole) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as BoardRole)}
      className="h-8 rounded-md border border-input bg-card px-2 text-xs font-medium text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:opacity-60"
    >
      <option value="owner">Owner</option>
      <option value="editor">Editor</option>
      <option value="viewer">Viewer</option>
    </select>
  );
}

export function ShareDialog({
  open,
  onOpenChange,
  board,
  currentUserId,
  canManage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  board: BoardDto;
  currentUserId: string;
  canManage: boolean;
}) {
  const [members, setMembers] = React.useState<BoardMemberDto[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<InvitableBoardRole>("editor");
  const [inviteBusy, setInviteBusy] = React.useState(false);
  const [inviteError, setInviteError] = React.useState<string | null>(null);
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null);

  const loadMembers = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await apiFetch<{ data: BoardMemberDto[] }>(
        `/api/boards/${board.id}/members`,
      );
      setMembers(response.data);
    } catch (error) {
      setLoadError(errorMessage(error, "Could not load the people with access."));
    } finally {
      setLoading(false);
    }
  }, [board.id]);

  React.useEffect(() => {
    if (!open) return;
    setInviteError(null);
    setEmail("");
    setRole("editor");
    void loadMembers();
  }, [open, loadMembers]);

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
      const response = await apiFetch<{ data: BoardMemberDto }>(
        `/api/boards/${board.id}/members`,
        { method: "POST", json: { email: trimmed, role } },
      );
      toast.success(`${response.data.name} can now access this board as ${ROLE_LABEL[response.data.role].toLowerCase()}.`);
      setEmail("");
      await loadMembers();
    } catch (error) {
      setInviteError(errorMessage(error, "Could not invite that person."));
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleRoleChange(member: BoardMemberDto, nextRole: BoardRole) {
    setBusyUserId(member.userId);
    try {
      await apiFetch(`/api/boards/${board.id}/members/${member.userId}`, {
        method: "PATCH",
        json: { role: nextRole },
      });
      toast.success(`${member.name} is now ${nextRole === "owner" ? "an owner" : `a${nextRole === "editor" ? "n" : ""} ${nextRole}`}.`);
      await loadMembers();
    } catch (error) {
      toast.error(errorMessage(error, "Could not change that role."));
      await loadMembers();
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleRemove(member: BoardMemberDto) {
    setBusyUserId(member.userId);
    try {
      await apiFetch(`/api/boards/${board.id}/members/${member.userId}`, { method: "DELETE" });
      toast.success(`Removed ${member.name} from this board.`);
      await loadMembers();
    } catch (error) {
      toast.error(errorMessage(error, "Could not remove that member."));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleCopyLink() {
    const url = `${window.location.origin}/boards/${board.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Board link copied to clipboard.");
    } catch {
      toast.error("Couldn't copy the link. You can copy it from the address bar instead.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="share-dialog">
        <DialogHeader>
          <DialogTitle>Share “{board.title}”</DialogTitle>
          <DialogDescription>
            People with access can open this board. Editors can change the canvas; viewers can
            follow along in real time.
          </DialogDescription>
        </DialogHeader>

        {canManage ? (
          <form onSubmit={handleInvite} className="space-y-2" noValidate>
            <Label htmlFor="invite-email">Invite by email</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="invite-email"
                type="email"
                placeholder="teammate@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (inviteError) setInviteError(null);
                }}
                className="flex-1"
                autoComplete="off"
                data-testid="invite-email"
              />
              <select
                aria-label="Role for invited member"
                value={role}
                onChange={(event) => setRole(event.target.value as InvitableBoardRole)}
                className="h-9 rounded-md border border-input bg-card px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
                data-testid="invite-role"
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </select>
              <Button type="submit" disabled={inviteBusy} data-testid="invite-submit">
                {inviteBusy ? <Spinner /> : <UserPlus />} Invite
              </Button>
            </div>
            {inviteError ? (
              <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
                {inviteError}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {ROLE_DESCRIPTION[role]} They need a Forma account with this email.
              </p>
            )}
          </form>
        ) : (
          <p className="rounded-lg border border-border bg-surface-subtle px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            Only board owners can invite people or change access.
          </p>
        )}

        <div className="rounded-xl border border-border">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
            <Users className="size-3.5" /> People with access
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
            <ul className="scrollbar-thin max-h-72 divide-y divide-border overflow-y-auto" data-testid="members-list">
              {members.map((member) => {
                const locked = member.implicit === true;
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
                        {isSelf ? <span className="text-xs font-normal text-muted-foreground">(you)</span> : null}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                    </div>
                    {canManage && !locked ? (
                      <>
                        <RoleSelect
                          value={member.role}
                          disabled={busy}
                          label={`Role for ${member.name}`}
                          onChange={(next) => void handleRoleChange(member, next)}
                        />
                        <Button
                          variant="destructive-ghost"
                          size="icon-sm"
                          aria-label={`Remove ${member.name}`}
                          disabled={busy}
                          onClick={() => void handleRemove(member)}
                        >
                          {busy ? <Spinner /> : <Trash2 />}
                        </Button>
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {locked ? (
                          <span title="The workspace owner always has full access to boards in their workspace.">
                            <Badge variant="primary">{ROLE_LABEL[member.role]}</Badge>
                          </span>
                        ) : (
                          <Badge variant={member.role === "owner" ? "primary" : "outline"}>
                            {ROLE_LABEL[member.role]}
                          </Badge>
                        )}
                        {canManage && locked ? (
                          <span className="hidden text-[11px] text-subtle-foreground sm:inline">
                            Workspace owner
                          </span>
                        ) : null}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className={cn("text-xs text-muted-foreground", !canManage && "sm:max-w-[60%]")}>
            {canManage
              ? "Changes to access apply immediately, including to people already on the board."
              : "Ask a board owner if you need different permissions."}
          </p>
          <Button variant="outline" size="sm" onClick={() => void handleCopyLink()}>
            <Link2 /> Copy board link
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
