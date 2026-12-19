"use client";

import * as React from "react";
import { Activity } from "lucide-react";
import type { Page, WorkspaceActivityDto, WorkspaceDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/primitives";
import { apiFetch, errorMessage } from "@/lib/api-client";

const ACTION_LABEL: Record<string, string> = {
  "workspace.created": "created the workspace",
  "workspace.renamed": "renamed the workspace",
  "workspace.member_added": "added a workspace member",
  "workspace.member_removed": "removed a workspace member",
  "workspace.invited": "invited someone to the workspace",
  "workspace.invitation_revoked": "revoked a workspace invitation",
  "board.created": "created a board",
  "board.renamed": "renamed a board",
  "board.deleted": "deleted a board",
  "board.archived": "archived a board",
  "board.restored": "restored a board",
  "board.moved": "moved a board",
  "board.duplicated": "duplicated a board",
  "board.member_added": "added a board member",
  "board.member_removed": "removed a board member",
  "board.member_role_changed": "changed a board member role",
  "board.invited": "invited someone to a board",
  "board.invitation_revoked": "revoked a board invitation",
  "board.link_created": "created an invite link",
  "board.link_revoked": "revoked an invite link",
  "board.snapshot_restored": "restored a board snapshot",
  "board.asset_uploaded": "uploaded an image",
  "security.account_deleted": "deleted an account",
  "security.password_reset": "reset a password",
};

const PAGE_SIZE = 25;

export function WorkspaceActivityDialog({
  open,
  onOpenChange,
  workspace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspace: WorkspaceDto;
}) {
  const [page, setPage] = React.useState<Page<WorkspaceActivityDto> | null>(null);
  const [pageNumber, setPageNumber] = React.useState(1);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(
    async (targetPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const result = await apiFetch<Page<WorkspaceActivityDto>>(
          `/api/workspaces/${workspace.id}/activity?page=${targetPage}&limit=${PAGE_SIZE}`,
        );
        setPage(result);
        setPageNumber(targetPage);
      } catch (err) {
        setError(errorMessage(err, "Could not load the activity log."));
      } finally {
        setLoading(false);
      }
    },
    [workspace.id],
  );

  React.useEffect(() => {
    if (!open) return;
    void load(1);
  }, [open, load]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" data-testid="workspace-activity-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Activity className="size-4" /> Activity log · {workspace.name}
          </DialogTitle>
          <DialogDescription>
            Security-relevant changes in this workspace: invitations, membership changes, board
            lifecycle and link management.
          </DialogDescription>
        </DialogHeader>
        <div className="scrollbar-thin max-h-96 overflow-y-auto rounded-xl border border-border">
          {loading && !page ? (
            <div className="flex items-center justify-center gap-2 px-3 py-8 text-sm text-muted-foreground">
              <Spinner /> Loading activity…
            </div>
          ) : error ? (
            <div className="space-y-2 px-3 py-6 text-center text-sm">
              <p className="text-destructive">{error}</p>
              <Button variant="outline" size="sm" onClick={() => void load(pageNumber)}>
                Try again
              </Button>
            </div>
          ) : !page || page.data.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              No activity recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-border" data-testid="activity-list">
              {page.data.map((entry) => (
                <li key={entry.id} className="px-3 py-2.5 text-sm">
                  <p className="text-foreground">
                    <span className="font-medium">{entry.actorName}</span>{" "}
                    {ACTION_LABEL[entry.action] ?? entry.action}
                    {entry.targetLabel ? (
                      <>
                        {" "}
                        <span className="font-medium">“{entry.targetLabel}”</span>
                      </>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {new Date(entry.createdAt).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
        {page && page.pagination.totalPages > 1 ? (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Page {page.pagination.page} of {page.pagination.totalPages} ·{" "}
              {page.pagination.total} events
            </span>
            <div className="flex gap-1.5">
              <Button
                variant="outline"
                size="xs"
                disabled={loading || pageNumber <= 1}
                onClick={() => void load(pageNumber - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="xs"
                disabled={loading || pageNumber >= page.pagination.totalPages}
                onClick={() => void load(pageNumber + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
