// @vitest-environment jsdom
// The accessibility of the acceptance screen of "Accounts and access", in both of its states.
import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { expect, it, vi } from "vitest";
import InvitationPage from "./invitation/[token]/page";
import AuthLayout from "./layout";

// The action and the database run on the server; the page is tested on what they can answer.
const { invitationIsValid } = vi.hoisted(() => ({ invitationIsValid: vi.fn() }));
vi.mock("./actions", () => ({ acceptInvitationAction: vi.fn() }));
vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  invitationIsValid,
}));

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

it("has no axe violation with the form of a valid link nor with the invalid-link message", async () => {
  invitationIsValid.mockResolvedValue(true);
  const valid = render(await pageOf("abc"));
  expect(screen.getByRole("button", { name: "Create the account" })).toBeInTheDocument();
  expect(await violations(valid.container)).toEqual([]);
  valid.unmount();

  invitationIsValid.mockResolvedValue(false);
  const invalid = render(await pageOf("unknown"));
  expect(screen.getByRole("alert")).toHaveTextContent("This invitation is no longer valid");
  expect(invalid.container.querySelector("form")).toBeNull();
  expect(await violations(invalid.container)).toEqual([]);
});
