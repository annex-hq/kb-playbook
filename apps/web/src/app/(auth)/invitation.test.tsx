// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import InvitationPage from "./invitation/[token]/page";
import AuthLayout from "./layout";

// The action and the database run on the server; the page is tested on what they can answer.
const { acceptInvitationAction, invitationIsValid } = vi.hoisted(() => ({
  acceptInvitationAction: vi.fn(),
  invitationIsValid: vi.fn(),
}));
vi.mock("./actions", () => ({ acceptInvitationAction }));
vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  invitationIsValid,
}));

const INVALID = "This invitation is no longer valid. Ask an admin for a new one.";

beforeEach(() => vi.clearAllMocks());

const pageOf = async (token: string) => (
  <AuthLayout>{await InvitationPage({ params: Promise.resolve({ token }) })}</AuthLayout>
);

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("invitation page", () => {
  it("shows the form of a valid link, with and without errors, without axe violation", async () => {
    invitationIsValid.mockResolvedValue(true);
    const { container } = render(await pageOf("abc"));

    expect(invitationIsValid).toHaveBeenCalledWith({ kind: "anonymous" }, { token: "abc" });
    for (const label of ["Login", "Display name", "Password", "Confirm the password"]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(container.querySelector('input[name="token"]')).toHaveValue("abc");
    expect(await violations(container)).toEqual([]);

    acceptInvitationAction.mockResolvedValue({
      errors: { login: "This login is already taken" },
      values: { login: "grace" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Create the account" }));
    expect(await screen.findByText("This login is already taken")).toBeInTheDocument();
    expect(screen.getByLabelText("Login")).toHaveFocus();
    expect(await violations(container)).toEqual([]);
  });

  it("shows the message and no form for a link that is not valid", async () => {
    invitationIsValid.mockResolvedValue(false);
    const { container } = render(await pageOf("gone"));

    expect(screen.getByText(INVALID)).toBeInTheDocument();
    expect(container.querySelector("form")).toBeNull();
    expect(await violations(container)).toEqual([]);
  });

  it("replaces the form with the message when the link stops being valid", async () => {
    invitationIsValid.mockResolvedValue(true);
    acceptInvitationAction.mockResolvedValue({ errors: {}, values: {}, linkInvalid: true });
    const { container } = render(await pageOf("abc"));

    await userEvent.click(screen.getByRole("button", { name: "Create the account" }));

    expect(await screen.findByText(INVALID)).toBeInTheDocument();
    expect(container.querySelector("form")).toBeNull();
  });
});
