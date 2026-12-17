"use client";

import * as React from "react";
import { toast } from "sonner";
import { materializeElements } from "@forma/canvas-core";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorMessage } from "@/lib/api-client";
import {
  createComponent as saveComponentRequest,
  notifyComponentsChanged,
} from "../lib/component-library";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

export function SaveComponentDialog() {
  const runtime = useBoardRuntime();
  const open = useCanvasStore((state) => state.saveComponentOpen);
  const setOpen = useCanvasStore((state) => state.setSaveComponentOpen);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const selection = useCanvasStore.getState().selection;
    const selected = materializeElements(runtime.doc).filter((element) =>
      selection.has(element.id),
    );
    const named = selected.find((element) => element.name?.trim())?.name?.trim();
    const textElement = selected.find(
      (element) =>
        (element.type === "text" || element.type === "sticky") && element.text.trim().length > 0,
    );
    const text =
      textElement && (textElement.type === "text" || textElement.type === "sticky")
        ? textElement.text.trim().replace(/\s+/g, " ").slice(0, 40)
        : "";
    setName(named || text || "New component");
    setDescription("");
    setSaving(false);
  }, [open, runtime.doc]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const selection = useCanvasStore.getState().selection;
    const elements = materializeElements(runtime.doc).filter((element) =>
      selection.has(element.id),
    );
    const trimmedName = name.trim();
    if (elements.length === 0) {
      toast.error("Select at least one object to save.");
      return;
    }
    if (!trimmedName) {
      toast.error("Give your component a name.");
      return;
    }
    setSaving(true);
    try {
      const component = await saveComponentRequest({
        name: trimmedName,
        ...(description.trim() ? { description: description.trim() } : {}),
        elements: elements as unknown[],
      });
      notifyComponentsChanged();
      toast.success(`Saved “${component.name}” to your library`);
      setOpen(false);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save that component."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent data-testid="save-component-dialog" className="max-w-md">
        <DialogHeader>
          <DialogTitle>Save to shape library</DialogTitle>
          <DialogDescription>
            Save the selected objects as a reusable component you can insert or drag onto any
            board.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Name</span>
            <input
              autoFocus
              value={name}
              maxLength={80}
              required
              data-testid="component-name-input"
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Database icon"
              className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Description <span className="font-normal">(optional)</span>
            </span>
            <textarea
              value={description}
              maxLength={300}
              rows={3}
              data-testid="component-description-input"
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What is this component for?"
              className="w-full resize-none rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
            />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} data-testid="save-component-submit">
              {saving ? "Saving…" : "Save component"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
