"use client";

import * as React from "react";
import {
  Check,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  addCommentReply,
  createCommentThread,
  createElementId,
  deleteCommentReply,
  deleteCommentThread,
  LOCAL_ORIGIN,
  resolveCommentAnchor,
  setCommentResolved,
  worldToScreen,
  type CommentAnchor,
  type CommentAuthor,
  type CommentThread,
} from "@forma/canvas-core";
import { presenceColorFor } from "@forma/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDocComments } from "../hooks/use-comments";
import { useDocElements } from "../hooks/use-elements";
import { useBoardRuntime } from "../runtime";
import { useCanvasStore } from "../store";

function formatCommentTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function CommentLayer() {
  const runtime = useBoardRuntime();
  const comments = useDocComments(runtime.doc);
  const elements = useDocElements(runtime.doc);
  const viewport = useCanvasStore((state) => state.viewport);
  const stageSize = useCanvasStore((state) => state.stageSize);
  const selfUser = useCanvasStore((state) => state.selfUser);
  const boardRole = useCanvasStore((state) => state.boardRole);
  const commentDraft = useCanvasStore((state) => state.commentDraft);
  const activeCommentId = useCanvasStore((state) => state.activeCommentId);
  const setCommentDraft = useCanvasStore((state) => state.setCommentDraft);
  const setActiveCommentId = useCanvasStore((state) => state.setActiveCommentId);
  const [draftBody, setDraftBody] = React.useState("");

  const lookup = React.useMemo(() => {
    const map = new Map(elements.map((element) => [element.id, element]));
    return (id: string) => map.get(id) ?? null;
  }, [elements]);

  const author: CommentAuthor = React.useMemo(
    () =>
      selfUser
        ? { id: selfUser.id, name: selfUser.name }
        : { id: "anonymous", name: "Anonymous" },
    [selfUser],
  );

  React.useEffect(() => {
    setDraftBody("");
  }, [commentDraft]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (commentDraft) {
        setCommentDraft(null);
        return;
      }
      if (activeCommentId) setActiveCommentId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeCommentId, commentDraft, setActiveCommentId, setCommentDraft]);

  const activeThread = activeCommentId
    ? comments.find((thread) => thread.id === activeCommentId) ?? null
    : null;

  const pointForAnchor = (anchor: CommentAnchor) =>
    worldToScreen(resolveCommentAnchor(anchor, lookup), viewport);

  const submitDraft = () => {
    if (!commentDraft) return;
    const thread = createCommentThread(
      runtime.doc,
      {
        id: createElementId(),
        author,
        body: draftBody,
        anchor: commentDraft,
      },
      LOCAL_ORIGIN,
    );
    if (!thread) return;
    runtime.notifyLocalEdit();
    setCommentDraft(null);
    setDraftBody("");
    setActiveCommentId(thread.id);
  };

  const draftScreen = commentDraft ? pointForAnchor(commentDraft) : null;
  const draftLeft = draftScreen
    ? Math.min(Math.max(8, draftScreen.x + 14), Math.max(8, stageSize.width - 320))
    : 0;
  const draftTop = draftScreen
    ? Math.min(Math.max(8, draftScreen.y + 10), Math.max(8, stageSize.height - 200))
    : 0;

  const activeScreen = activeThread ? pointForAnchor(activeThread.anchor) : null;
  const panelLeft = activeScreen
    ? Math.min(Math.max(8, activeScreen.x + 14), Math.max(8, stageSize.width - 336))
    : 0;
  const panelTop = activeScreen
    ? Math.min(Math.max(8, activeScreen.y + 10), Math.max(8, stageSize.height - 360))
    : 0;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {comments.map((thread) => {
        const screen = pointForAnchor(thread.anchor);
        if (
          screen.x < -40 ||
          screen.y < -40 ||
          screen.x > stageSize.width + 40 ||
          screen.y > stageSize.height + 40
        ) {
          return null;
        }
        const active = thread.id === activeCommentId;
        const color = presenceColorFor(thread.authorId);
        return (
          <button
            key={thread.id}
            type="button"
            data-testid="comment-pin"
            data-comment-id={thread.id}
            aria-label={`Comment by ${thread.authorName}: ${thread.body.slice(0, 60)}`}
            title={`${thread.authorName}: ${thread.body.slice(0, 120)}`}
            onClick={(event) => {
              event.stopPropagation();
              setCommentDraft(null);
              setActiveCommentId(active ? null : thread.id);
            }}
            className={cn(
              "pointer-events-auto absolute z-overlay flex h-7 max-w-[11rem] -translate-x-1/2 -translate-y-full items-center gap-1 rounded-full border px-1.5 text-xs font-medium shadow-md transition-transform hover:scale-105",
              thread.resolved
                ? "border-success/50 bg-success-soft text-success"
                : "border-border bg-card text-foreground",
              active && "ring-2 ring-primary/40",
            )}
            style={{ left: screen.x, top: screen.y }}
          >
            <span
              className="flex size-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
              style={{ backgroundColor: thread.resolved ? "var(--success)" : color }}
            >
              {thread.resolved ? (
                <Check className="size-3" />
              ) : (
                thread.authorName.slice(0, 1).toUpperCase()
              )}
            </span>
            <span className="truncate">{thread.authorName.split(" ")[0]}</span>
            {thread.replies.length > 0 ? (
              <span className="rounded-full bg-surface-muted px-1 text-[10px] tabular-nums text-muted-foreground">
                {thread.replies.length}
              </span>
            ) : null}
          </button>
        );
      })}

      {commentDraft && draftScreen ? (
        <div
          role="dialog"
          aria-label="New comment"
          data-testid="comment-composer"
          className="pointer-events-auto absolute z-panel w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg"
          style={{ left: draftLeft, top: draftTop }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <MessageSquarePlus className="size-3.5 text-primary" />
              New comment
            </span>
            <button
              type="button"
              aria-label="Cancel comment"
              className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
              onClick={() => setCommentDraft(null)}
            >
              <X className="size-3.5" />
            </button>
          </div>
          <p className="mb-2 text-[11px] text-muted-foreground">
            {commentDraft.elementId
              ? "Anchored to the selected object"
              : "Anchored to this canvas position"}
          </p>
          <textarea
            autoFocus
            value={draftBody}
            maxLength={2000}
            rows={3}
            placeholder="Leave a comment…"
            aria-label="Comment"
            data-testid="comment-input"
            onChange={(event) => setDraftBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                submitDraft();
              }
            }}
            className="w-full resize-none rounded-md border border-input bg-card px-2.5 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
          />
          <div className="mt-2 flex justify-end gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => setCommentDraft(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={draftBody.trim().length === 0}
              data-testid="comment-submit"
              onClick={submitDraft}
            >
              Comment
            </Button>
          </div>
        </div>
      ) : null}

      {activeThread && activeScreen ? (
        <CommentThreadPanel
          key={activeThread.id}
          thread={activeThread}
          runtime={runtime}
          author={author}
          canDeleteThread={
            selfUser !== null &&
            (selfUser.id === activeThread.authorId || boardRole === "owner")
          }
          canModerate
          selfUserId={selfUser?.id ?? null}
          onClose={() => setActiveCommentId(null)}
          style={{ left: panelLeft, top: panelTop }}
        />
      ) : null}
    </div>
  );
}

function CommentThreadPanel({
  thread,
  runtime,
  author,
  canDeleteThread,
  canModerate,
  selfUserId,
  onClose,
  style,
}: {
  thread: CommentThread;
  runtime: ReturnType<typeof useBoardRuntime>;
  author: CommentAuthor;
  canDeleteThread: boolean;
  canModerate: boolean;
  selfUserId: string | null;
  onClose: () => void;
  style: React.CSSProperties;
}) {
  const [replyBody, setReplyBody] = React.useState("");

  const submitReply = () => {
    if (!replyBody.trim()) return;
    const reply = addCommentReply(
      runtime.doc,
      thread.id,
      { id: createElementId(), author, body: replyBody },
      LOCAL_ORIGIN,
    );
    if (!reply) return;
    runtime.notifyLocalEdit();
    setReplyBody("");
  };

  const toggleResolved = () => {
    if (
      setCommentResolved(
        runtime.doc,
        thread.id,
        !thread.resolved,
        author,
        LOCAL_ORIGIN,
      )
    ) {
      runtime.notifyLocalEdit();
    }
  };

  const removeThread = () => {
    if (deleteCommentThread(runtime.doc, thread.id, LOCAL_ORIGIN)) {
      runtime.notifyLocalEdit();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-label={`Comment thread by ${thread.authorName}`}
      data-testid="comment-thread"
      className="pointer-events-auto absolute z-panel flex max-h-[min(28rem,calc(100vh-2rem))] w-80 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
      style={style}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <MessageSquarePlus className="size-3.5" /> Comment
        </span>
        <div className="flex items-center gap-0.5">
          {canModerate ? (
            <button
              type="button"
              title={thread.resolved ? "Reopen comment" : "Resolve comment"}
              aria-label={thread.resolved ? "Reopen comment" : "Resolve comment"}
              data-testid="comment-resolve"
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
              onClick={toggleResolved}
            >
              {thread.resolved ? (
                <RotateCcw className="size-3.5" />
              ) : (
                <Check className="size-3.5" />
              )}
            </button>
          ) : null}
          {canDeleteThread ? (
            <button
              type="button"
              title="Delete comment"
              aria-label="Delete comment"
              data-testid="comment-delete"
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
              onClick={removeThread}
            >
              <Trash2 className="size-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            title="Close"
            aria-label="Close comment thread"
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            onClick={onClose}
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {thread.resolved ? (
        <div className="flex items-center gap-1.5 border-b border-success/30 bg-success-soft px-3 py-1.5 text-[11px] font-medium text-success">
          <Check className="size-3.5" />
          Resolved
          {thread.resolvedByName ? ` by ${thread.resolvedByName}` : ""}
        </div>
      ) : null}

      <div className="scrollbar-thin flex-1 overflow-y-auto px-3 py-2.5">
        <div className="flex items-start gap-2">
          <span
            className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
            style={{ backgroundColor: presenceColorFor(thread.authorId) }}
          >
            {thread.authorName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-xs font-semibold text-foreground">{thread.authorName}</span>
              <span className="text-[11px] text-muted-foreground">
                {formatCommentTime(thread.createdAt)}
              </span>
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
              {thread.body}
            </p>
          </div>
        </div>

        {thread.replies.length > 0 ? (
          <ul className="mt-3 space-y-2.5 border-l-2 border-border pl-3">
            {thread.replies.map((reply) => (
              <li key={reply.id} className="flex items-start gap-2" data-testid="comment-reply">
                <span
                  className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
                  style={{ backgroundColor: presenceColorFor(reply.authorId) }}
                >
                  {reply.authorName.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-xs font-semibold text-foreground">
                      {reply.authorName}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {formatCommentTime(reply.createdAt)}
                    </span>
                    {selfUserId === reply.authorId ? (
                      <button
                        type="button"
                        aria-label="Delete reply"
                        title="Delete reply"
                        className="ml-auto text-muted-foreground hover:text-destructive"
                        onClick={() => {
                          if (
                            deleteCommentReply(runtime.doc, thread.id, reply.id, LOCAL_ORIGIN)
                          ) {
                            runtime.notifyLocalEdit();
                          }
                        }}
                      >
                        <Trash2 className="size-3" />
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-foreground">
                    {reply.body}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="border-t border-border p-2.5">
        <div className="flex items-end gap-1.5">
          <textarea
            value={replyBody}
            maxLength={2000}
            rows={2}
            placeholder="Reply…"
            aria-label="Reply"
            data-testid="comment-reply-input"
            onChange={(event) => setReplyBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                submitReply();
              }
            }}
            className="min-h-0 flex-1 resize-none rounded-md border border-input bg-card px-2.5 py-1.5 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
          />
          <Button
            size="icon-sm"
            aria-label="Send reply"
            data-testid="comment-reply-submit"
            disabled={replyBody.trim().length === 0}
            onClick={submitReply}
          >
            <Send />
          </Button>
        </div>
      </div>
    </div>
  );
}
