"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { BoardDto, WorkspaceDto } from "@forma/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Spinner } from "@/components/ui/primitives";
import { apiFetch, errorMessage } from "@/lib/api-client";

function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}

/* Create workspace ------------------------------------------------------- */
export function CreateWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setName("");
      setError(null);
    }
  }, [open]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give your workspace a name.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: WorkspaceDto }>("/api/workspaces", {
        method: "POST",
        json: { name: trimmed },
      });
      toast.success(`Workspace “${res.data.name}” created`);
      onOpenChange(false);
      router.push(`/workspaces/${res.data.id}`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not create the workspace."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Create a workspace</DialogTitle>
          <DialogDescription>
            Workspaces group related boards. You can rename or delete it later.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <InlineError message={error} />
          <div className="space-y-1.5">
            <Label htmlFor="workspace-name">Workspace name</Label>
            <Input
              id="workspace-name"
              autoFocus
              placeholder="e.g. Product Design"
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner /> : null} Create workspace
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* Create board ----------------------------------------------------------- */
export function CreateBoardDialog({
  open,
  onOpenChange,
  workspaces,
  defaultWorkspaceId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaces: WorkspaceDto[];
  defaultWorkspaceId?: string | null;
}) {
  const router = useRouter();
  const [workspaceId, setWorkspaceId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setWorkspaceId(defaultWorkspaceId ?? workspaces[0]?.id ?? "");
      setTitle("");
      setError(null);
    }
  }, [open, defaultWorkspaceId, workspaces]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const trimmed = title.trim();
    if (!workspaceId) {
      setError("Choose a workspace for this board.");
      return;
    }
    if (!trimmed) {
      setError("Give your board a title.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: BoardDto }>("/api/boards", {
        method: "POST",
        json: { workspaceId, title: trimmed },
      });
      toast.success("Board created");
      onOpenChange(false);
      router.push(`/boards/${res.data.id}`);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not create the board."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New board</DialogTitle>
          <DialogDescription>
            Boards start empty and are private to the people you invite.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <InlineError message={error} />
          <div className="space-y-1.5">
            <Label htmlFor="board-workspace">Workspace</Label>
            <select
              id="board-workspace"
              value={workspaceId}
              onChange={(event) => setWorkspaceId(event.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
            >
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="board-title">Board title</Label>
            <Input
              id="board-title"
              autoFocus
              placeholder="e.g. Onboarding flow"
              maxLength={80}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || workspaces.length === 0}>
              {busy ? <Spinner /> : null} Create board
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* Rename (workspace or board) -------------------------------------------- */
export function RenameDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  initialValue,
  maxLength,
  endpoint,
  successMessage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  label: string;
  initialValue: string;
  maxLength: number;
  endpoint: string;
  successMessage: string;
}) {
  const router = useRouter();
  const [value, setValue] = React.useState(initialValue);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setValue(initialValue);
      setError(null);
    }
  }, [open, initialValue]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const trimmed = value.trim();
    if (!trimmed) {
      setError(`${label} is required.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(endpoint, { method: "PATCH", json: { [label === "Workspace name" ? "name" : "title"]: trimmed } });
      toast.success(successMessage);
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not save your changes."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <InlineError message={error} />
          <div className="space-y-1.5">
            <Label htmlFor="rename-input">{label}</Label>
            <Input
              id="rename-input"
              autoFocus
              maxLength={maxLength}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner /> : null} Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* Delete confirmation ---------------------------------------------------- */
export function DeleteDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  endpoint,
  successMessage,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  endpoint: string;
  successMessage: string;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) setError(null);
  }, [open]);

  async function onConfirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(endpoint, { method: "DELETE" });
      toast.success(successMessage);
      onOpenChange(false);
      onDeleted?.();
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not delete. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <InlineError message={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={() => void onConfirm()} disabled={busy}>
            {busy ? <Spinner /> : null} {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
