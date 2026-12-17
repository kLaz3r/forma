"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Mail, X } from "lucide-react";
import { toast } from "sonner";
import type { InvitationDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { Badge, Spinner } from "@/components/ui/primitives";
import { apiFetch, errorMessage } from "@/lib/api-client";

export function PendingInvitations() {
  const router = useRouter();
  const [invitations, setInvitations] = React.useState<InvitationDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    try {
      const response = await apiFetch<{ data: InvitationDto[] }>("/api/invitations");
      setInvitations(response.data);
    } catch {
      setInvitations([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function respond(invitation: InvitationDto, action: "accept" | "reject") {
    if (busyId) return;
    setBusyId(invitation.id);
    try {
      const response = await apiFetch<{
        data: { boardId: string | null; workspaceId: string | null };
      }>(`/api/invitations/${invitation.id}/${action}`, { method: "POST" });
      setInvitations((current) => current.filter((item) => item.id !== invitation.id));
      if (action === "reject") {
        toast.success(`Declined invitation to ${invitation.targetName}`);
        return;
      }
      toast.success(`Joined ${invitation.targetName}`);
      if (response.data.boardId) router.push(`/boards/${response.data.boardId}`);
      else if (response.data.workspaceId) {
        router.push(`/workspaces/${response.data.workspaceId}`);
      }
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error, "Could not respond to that invitation."));
    } finally {
      setBusyId(null);
    }
  }

  if (loading || invitations.length === 0) return null;

  return (
    <section
      data-testid="pending-invitations"
      className="mx-auto mb-6 w-full max-w-7xl rounded-xl border border-primary/25 bg-primary-soft/60 p-3 sm:px-4"
      aria-label="Pending invitations"
    >
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary-soft-foreground">
        <Mail className="size-3.5" /> Pending invitations
      </div>
      <ul className="space-y-2">
        {invitations.map((invitation) => {
          const busy = busyId === invitation.id;
          return (
            <li
              key={invitation.id}
              data-testid="pending-invitation-item"
              className="flex flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2.5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {invitation.invitedByName} invited you to {invitation.scope}{" "}
                  <span className="font-semibold">{invitation.targetName}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Expires {new Date(invitation.expiresAt).toLocaleString()}
                </p>
              </div>
              <Badge variant={invitation.role === "viewer" ? "outline" : "primary"}>
                {invitation.scope === "board" ? invitation.role : "member"}
              </Badge>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  disabled={busy}
                  data-testid="pending-invitation-accept"
                  onClick={() => void respond(invitation, "accept")}
                >
                  {busy ? <Spinner /> : <Check />} Accept
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  data-testid="pending-invitation-reject"
                  onClick={() => void respond(invitation, "reject")}
                >
                  <X /> Decline
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
