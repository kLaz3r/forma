// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CommandPalette } from "@/features/command-palette/command-palette";

const routerMocks = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: "/dashboard",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerMocks.push }),
  usePathname: () => routerMocks.pathname,
}));

beforeEach(() => {
  document.documentElement.classList.remove("dark");
  document.documentElement.style.colorScheme = "";
  window.localStorage.clear();
  routerMocks.push.mockReset();
  routerMocks.pathname = "/dashboard";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      status: 200,
      ok: true,
      text: async () =>
        JSON.stringify({
          data: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              workspaceId: "22222222-2222-4222-8222-222222222222",
              workspaceName: "Design",
              title: "Roadmap",
              role: "owner",
              createdById: "u1",
              createdByName: "Ada",
              memberCount: 1,
              isFavorite: false,
              archivedAt: null,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
        }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPalette() {
  return render(
    <ThemeProvider>
      <TooltipProvider>
        <CommandPalette />
      </TooltipProvider>
    </ThemeProvider>,
  );
}

describe("CommandPalette", () => {
  it("opens with Ctrl/Cmd+K and toggles the theme from a command", async () => {
    const user = userEvent.setup();
    renderPalette();
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    });
    const input = await screen.findByTestId("command-palette-input");
    await user.type(input, "dark mode");
    const item = await screen.findByRole("option", { name: /switch to dark mode/i });
    await user.click(item);

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument();
  });

  it("navigates to a board found through search", async () => {
    const user = userEvent.setup();
    renderPalette();
    act(() => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });
    const input = await screen.findByTestId("command-palette-input");
    await user.type(input, "roadmap");
    const item = await screen.findByRole("option", { name: /open board: roadmap/i });
    await waitFor(() => expect(item).toBeEnabled());
    await user.click(item);
    expect(routerMocks.push).toHaveBeenCalledWith(
      "/boards/11111111-1111-4111-8111-111111111111",
    );
  });
});
