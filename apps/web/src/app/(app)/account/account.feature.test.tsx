// @vitest-environment jsdom
// The token scenario of "Accounts and access" on the rendered Account screen.
import type { MemberPrincipal, TokenSummary } from "@annex-hq/auth";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { expect, it, vi } from "vitest";
import AppLayout from "../layout";
import AccountPage from "./page";

// The actions and the database run on the server: here they are a state the screen reads again.
const server = vi.hoisted(() => ({ tokens: [] as unknown[] }));
vi.mock("./actions", () => ({
  changeDisplayNameAction: vi.fn(),
  changePasswordAction: vi.fn(),
  createTokenAction: async (data: FormData) => {
    server.tokens.push({
      id: "t1",
      name: String(data.get("name")),
      scope: data.get("scope"),
      createdAt: new Date("2026-01-01T09:30:00Z"),
      lastUsedAt: null,
      revokedAt: null,
    } as TokenSummary);
    return { token: "kb_plaintext" };
  },
  revokeTokenAction: async (id: string) => {
    server.tokens = server.tokens.filter((token) => (token as TokenSummary).id !== id);
  },
}));
vi.mock("../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../lib/principal", () => ({
  getPrincipal: async (): Promise<MemberPrincipal> => ({
    kind: "member",
    member: { userId: "u1", displayName: "Ada", profile: "member" },
    credential: { kind: "session", sessionHash: "unused" },
  }),
}));
vi.mock("../../../env", () => ({ env: { APP_URL: "https://kb.example.test" } }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/account" }));
vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  getOwnLogin: async () => "ada",
  listTokens: async () => [...server.tokens],
}));

const screenOf = async () => AppLayout({ children: await AccountPage() });

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

it("S12: a member creates a token shown once, then revokes it after a confirmation", async () => {
  const user = userEvent.setup();
  const view = render(await screenOf());
  expect(screen.getByText("No tokens yet")).toBeInTheDocument();
  expect(await violations(view.container)).toEqual([]);

  await user.type(screen.getByLabelText("Token name"), "laptop");
  await user.click(screen.getByRole("button", { name: "Create token" }));

  const field = await screen.findByLabelText("Token");
  expect(field).toHaveValue("kb_plaintext");
  // What the revalidation of the action does: the page renders again.
  view.rerender(await screenOf());
  expect(screen.getByRole("listitem", { name: "laptop" })).toBeInTheDocument();
  expect(await violations(view.container)).toEqual([]);

  view.unmount();
  const again = render(await screenOf());
  expect(screen.queryByLabelText("Token")).not.toBeInTheDocument();
  expect(again.container.innerHTML).not.toContain("kb_plaintext");

  const revoke = () =>
    within(screen.getByRole("listitem", { name: "laptop" })).getByRole("button", {
      name: "Revoke",
    });
  await user.click(revoke());
  const dialog = screen.getByRole("dialog", { name: "Revoke this token?" });
  expect(server.tokens).toHaveLength(1);
  await user.click(within(dialog).getByRole("button", { name: "Revoke" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  again.rerender(await screenOf());
  expect(screen.queryByRole("listitem", { name: "laptop" })).not.toBeInTheDocument();
  expect(screen.getByText("No tokens yet")).toBeInTheDocument();
});
