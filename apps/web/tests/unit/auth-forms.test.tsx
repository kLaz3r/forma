// @vitest-environment jsdom
import * as React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  signInEmail: vi.fn(),
  signUpEmail: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));

vi.mock("@/lib/auth-client", () => ({
  signIn: { email: mocks.signInEmail },
  signUp: { email: mocks.signUpEmail },
  signOut: vi.fn(),
  useSession: vi.fn(),
  authClient: {},
}));

import { SignInForm, SignUpForm } from "@/features/auth/components/auth-forms";

beforeEach(() => {
  mocks.push.mockReset();
  mocks.refresh.mockReset();
  mocks.signInEmail.mockReset();
  mocks.signUpEmail.mockReset();
});

describe("SignInForm", () => {
  it("requires email and password before calling the server", async () => {
    const user = userEvent.setup();
    render(<SignInForm next="/dashboard" />);
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/enter your email and password/i);
    expect(mocks.signInEmail).not.toHaveBeenCalled();
  });

  it("signs in and redirects to the requested page", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    render(<SignInForm next="/boards/abc" />);
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith("/boards/abc");
    });
    expect(mocks.signInEmail).toHaveBeenCalledWith({
      email: "ada@example.com",
      password: "correct-horse-battery",
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows a friendly message for invalid credentials", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockResolvedValue({
      data: null,
      error: { message: "Invalid email or password" },
    });
    render(<SignInForm next="/dashboard" />);
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /email and password combination doesn't match/i,
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("handles network failures gracefully", async () => {
    const user = userEvent.setup();
    mocks.signInEmail.mockRejectedValue(new Error("offline"));
    render(<SignInForm next="/dashboard" />);
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't reach the server/i);
  });
});

describe("SignUpForm", () => {
  it("validates name, email and password before submitting", async () => {
    const user = userEvent.setup();
    render(<SignUpForm next="/dashboard" />);
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/enter your name/i);

    await user.type(screen.getByLabelText("Full name"), "Ada Lovelace");
    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid email/i);

    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 8 characters/i);
    expect(mocks.signUpEmail).not.toHaveBeenCalled();
  });

  it("creates an account and redirects to the next path", async () => {
    const user = userEvent.setup();
    mocks.signUpEmail.mockResolvedValue({ data: { user: { id: "u2" } }, error: null });
    render(<SignUpForm next="/dashboard" />);
    await user.type(screen.getByLabelText("Full name"), "  Ada Lovelace ");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/dashboard"));
    expect(mocks.signUpEmail).toHaveBeenCalledWith({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "correct-horse-battery",
    });
  });

  it("surfaces duplicate-account errors", async () => {
    const user = userEvent.setup();
    mocks.signUpEmail.mockResolvedValue({
      data: null,
      error: { message: "User already exists" },
    });
    render(<SignUpForm next="/dashboard" />);
    await user.type(screen.getByLabelText("Full name"), "Ada Lovelace");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/already exists/i);
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
