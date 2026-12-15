// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import AuthLayout from "./layout";
import { SetupForm } from "./SetupForm";
import { SignInForm } from "./SignInForm";

// The actions run on the server; the forms are tested on the states they can return.
const { setupAction, signInAction } = vi.hoisted(() => ({
  setupAction: vi.fn(),
  signInAction: vi.fn(),
}));
vi.mock("./actions", () => ({ setupAction, signInAction }));

const empty = { errors: {}, values: {} };

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("SetupForm", () => {
  it("has labelled fields and no axe violation, with and without errors", async () => {
    setupAction.mockResolvedValue(empty);
    const { container } = render(
      <AuthLayout>
        <h1>Set up</h1>
        <SetupForm />
      </AuthLayout>,
    );
    for (const label of [
      "Setup secret",
      "Login",
      "Display name",
      "Password",
      "Confirm the password",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(await violations(container)).toEqual([]);

    setupAction.mockResolvedValue({
      errors: {
        setupSecret: "The setup secret is incorrect",
        password: "Use at least 12 characters",
      },
      values: {},
    });
    await userEvent.click(screen.getByRole("button", { name: "Create the account" }));
    expect(await screen.findByText("The setup secret is incorrect")).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("shows each error under its field and moves focus to the first field in error", async () => {
    setupAction.mockResolvedValue({
      errors: { login: "Bad login", passwordConfirmation: "Passwords do not match" },
      values: { login: "Ada Lovelace" },
    });
    render(<SetupForm />);
    await userEvent.click(screen.getByRole("button", { name: "Create the account" }));

    const login = screen.getByLabelText("Login");
    expect(await screen.findByText("Bad login")).toBeInTheDocument();
    expect(login).toHaveFocus();
    expect(login).toHaveAccessibleDescription("Bad login");
    expect(screen.getByLabelText("Confirm the password")).toHaveAccessibleDescription(
      "Passwords do not match",
    );
    expect(screen.getByLabelText("Setup secret")).not.toHaveAttribute("aria-invalid");
  });
});

describe("SignInForm", () => {
  it("has labelled fields, a hidden return address, no recovery link and no axe violation", async () => {
    signInAction.mockResolvedValue(empty);
    const { container } = render(
      <AuthLayout>
        <h1>Sign in</h1>
        <SignInForm next="/entries" />
      </AuthLayout>,
    );
    expect(screen.getByLabelText("Login")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(container.querySelector('input[name="next"]')).toHaveValue("/entries");
    expect(screen.queryByRole("link", { name: /forgot|reset|recover/i })).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("shows the error under the password and focuses it", async () => {
    signInAction.mockResolvedValue({
      errors: { password: "Login or password is incorrect" },
      values: { login: "ada" },
    });
    render(<SignInForm next="/" />);
    await userEvent.type(screen.getByLabelText("Login"), "ada");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const password = screen.getByLabelText("Password");
    expect(await screen.findByText("Login or password is incorrect")).toBeInTheDocument();
    expect(password).toHaveFocus();
    expect(password).toHaveAccessibleDescription("Login or password is incorrect");
    expect(screen.getByLabelText("Login")).toHaveValue("ada");
  });
});
