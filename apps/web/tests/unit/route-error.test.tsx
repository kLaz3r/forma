// @vitest-environment jsdom
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouteError } from "@/components/route-error";

describe("RouteError", () => {
  it("shows a recovery action and logs the error", async () => {
    const user = userEvent.setup();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const retry = vi.fn();
    render(
      <RouteError
        error={{ digest: "abc123" }}
        retry={retry}
        title="We couldn't open this board"
        message="Your work is safe."
      />,
    );

    expect(screen.getByTestId("route-error")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "We couldn't open this board" })).toBeInTheDocument();
    expect(screen.getByText("Reference: abc123")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to dashboard/i })).toHaveAttribute(
      "href",
      "/dashboard",
    );

    await user.click(screen.getByTestId("route-error-retry"));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
