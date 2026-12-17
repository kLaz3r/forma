// @vitest-environment jsdom
import * as React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ToolPalette } from "@/features/canvas/components/ToolPalette";
import { RemoteCursors } from "@/features/canvas/components/RemoteCursors";
import { useCanvasStore } from "@/features/canvas/store";

function renderWithProviders(ui: React.ReactNode) {
  return render(<TooltipProvider>{ui}</TooltipProvider>);
}

beforeEach(() => {
  useCanvasStore.getState().reset();
});

describe("ToolPalette", () => {
  it("only offers view tools to read-only viewers", () => {
    useCanvasStore.getState().setCanEdit(false);
    renderWithProviders(<ToolPalette />);
    expect(screen.getByTestId("tool-select")).toBeInTheDocument();
    expect(screen.getByTestId("tool-hand")).toBeInTheDocument();
    expect(screen.queryByTestId("tool-rectangle")).not.toBeInTheDocument();
    expect(screen.queryByTestId("tool-sticky")).not.toBeInTheDocument();
    expect(screen.queryByTestId("tool-pen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("tool-image")).not.toBeInTheDocument();
  });

  it("lets editors pick drawing tools and reflects the active tool", async () => {
    const user = userEvent.setup();
    useCanvasStore.getState().setCanEdit(true);
    renderWithProviders(<ToolPalette />);

    expect(screen.getByTestId("tool-select")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("tool-image")).toBeInTheDocument();
    await user.click(screen.getByTestId("tool-rectangle"));
    expect(useCanvasStore.getState().tool).toBe("rectangle");
    expect(screen.getByTestId("tool-rectangle")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("tool-select")).toHaveAttribute("aria-pressed", "false");

    await user.click(screen.getByTestId("tool-sticky"));
    expect(useCanvasStore.getState().tool).toBe("sticky");
  });

  it("blocks switching to a drawing tool when editing is not allowed", () => {
    const state = useCanvasStore.getState();
    state.setCanEdit(false);
    state.setTool("rectangle");
    expect(useCanvasStore.getState().tool).toBe("select");
    state.setTool("hand");
    expect(useCanvasStore.getState().tool).toBe("hand");
  });
});

describe("RemoteCursors", () => {
  const user = { id: "u2", name: "Maya", color: "#E11D48", avatarUrl: null };

  it("renders collaborator cursors at their projected screen position", () => {
    const state = useCanvasStore.getState();
    state.setViewport({ x: 100, y: 50, scale: 2 });
    state.setStageSize({ width: 1000, height: 800 });
    state.setPresence([
      { clientId: 7, state: { user, cursor: { x: 50, y: 25 }, selection: [] } },
    ]);
    render(<RemoteCursors />);
    const cursor = screen.getByTestId("remote-cursor");
    // world (50,25) -> screen (50*2+100, 25*2+50) = (200, 100)
    expect(cursor).toHaveStyle({ transform: "translate(200px, 100px)" });
    expect(cursor).toHaveTextContent("Maya");
  });

  it("ignores presence entries without a cursor or outside the viewport", () => {
    const state = useCanvasStore.getState();
    state.setViewport({ x: 0, y: 0, scale: 1 });
    state.setStageSize({ width: 500, height: 400 });
    state.setPresence([
      { clientId: 1, state: { user, cursor: null, selection: [] } },
      { clientId: 2, state: { user: { ...user, id: "u3", name: "Off" }, cursor: { x: 5000, y: 5000 }, selection: [] } },
      { clientId: 3, state: { user: { ...user, id: "u4", name: "Ines" }, cursor: { x: 10, y: 20 }, selection: [] } },
    ]);
    render(<RemoteCursors />);
    expect(screen.getAllByTestId("remote-cursor")).toHaveLength(1);
    expect(screen.getByTestId("remote-cursor")).toHaveTextContent("Ines");
  });
});
