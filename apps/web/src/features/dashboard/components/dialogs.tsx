"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  BOARD_TEMPLATES,
  type BoardDto,
  type BoardTemplateId,
  type WorkspaceDto,
} from "@forma/shared";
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
  defaultTemplate = "blank",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaces: WorkspaceDto[];
  defaultWorkspaceId?: string | null;
  defaultTemplate?: BoardTemplateId;
}) {
  const router = useRouter();
  const [workspaceId, setWorkspaceId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [template, setTemplate] = React.useState<BoardTemplateId>("blank");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setWorkspaceId(defaultWorkspaceId ?? workspaces[0]?.id ?? "");
      setTitle("");
      setTemplate(defaultTemplate);
      setError(null);
    }
  }, [open, defaultWorkspaceId, defaultTemplate, workspaces]);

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
        json: { workspaceId, title: trimmed, template },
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
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New board</DialogTitle>
          <DialogDescription>
            Pick a starting point. Boards are private to the people you invite.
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
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium text-foreground">Template</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="board-template-picker">
              {BOARD_TEMPLATES.map((option) => {
                const active = template === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`template-${option.id}`}
                    onClick={() => setTemplate(option.id)}
                    className={
                      active
                        ? "rounded-lg border border-primary bg-primary-soft px-2.5 py-2 text-left text-primary-soft-foreground shadow-xs"
                        : "rounded-lg border border-border bg-card px-2.5 py-2 text-left text-foreground transition-colors hover:border-border-strong hover:bg-surface-muted"
                    }
                  >
                    <span className="block text-xs font-semibold">{option.name}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                      {option.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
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

/* Move board to another workspace ---------------------------------------- */
export function MoveBoardDialog({
  open,
  onOpenChange,
  board,
  workspaces,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  board: BoardDto;
  workspaces: WorkspaceDto[];
}) {
  const router = useRouter();
  const targets = workspaces.filter((workspace) => workspace.id !== board.workspaceId);
  const [workspaceId, setWorkspaceId] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      const first = workspaces.find((workspace) => workspace.id !== board.workspaceId);
      setWorkspaceId(first?.id ?? "");
      setError(null);
    }
  }, [open, board.workspaceId, workspaces]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!workspaceId) {
      setError("Choose a destination workspace.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/boards/${board.id}/move`, {
        method: "POST",
        json: { workspaceId },
      });
      toast.success(`Moved “${board.title}”`);
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not move the board."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Move “{board.title}”</DialogTitle>
          <DialogDescription>
            Choose another workspace you belong to. Existing board members keep their access.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <InlineError message={error} />
          {targets.length === 0 ? (
            <p className="rounded-md border border-border bg-surface-subtle px-3 py-2 text-sm text-muted-foreground">
              You need another workspace before this board can be moved. Create one from the
              dashboard sidebar first.
            </p>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="move-board-workspace">Destination workspace</Label>
              <select
                id="move-board-workspace"
                value={workspaceId}
                onChange={(event) => setWorkspaceId(event.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
              >
                {targets.map((workspace) => (
                  <option key={workspace.id} value={workspace.id}>
                    {workspace.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">Currently in {board.workspaceName}.</p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || targets.length === 0}>
              {busy ? <Spinner /> : null} Move board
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
