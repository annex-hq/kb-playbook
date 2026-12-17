// @vitest-environment jsdom
import type { MemberPrincipal, TokenSummary } from "@annex-hq/auth";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "../layout";
import AccountPage from "./page";

// The actions and the database run on the server; the screen is tested on what they can return.
const mocks = vi.hoisted(() => ({
  changeDisplayNameAction: vi.fn(),
  changePasswordAction: vi.fn(),
  createTokenAction: vi.fn(),
  revokeTokenAction: vi.fn(),
  getPrincipal: vi.fn(),
  getOwnLogin: vi.fn(),
  listTokens: vi.fn(),
}));
vi.mock("./actions", () => ({
  changeDisplayNameAction: mocks.changeDisplayNameAction,
  changePasswordAction: mocks.changePasswordAction,
  createTokenAction: mocks.createTokenAction,
  revokeTokenAction: mocks.revokeTokenAction,
}));
vi.mock("../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../lib/principal", () => ({ getPrincipal: mocks.getPrincipal }));
vi.mock("../../../env", () => ({ env: { APP_URL: "https://kb.example.test" } }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/account" }));
vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  getOwnLogin: mocks.getOwnLogin,
  listTokens: mocks.listTokens,
}));

const principal: MemberPrincipal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

const token = (id: string, name: string, lastUsedAt: Date | null = null): TokenSummary => ({
  id,
  name,
  scope: "read_only",
  createdAt: new Date("2026-01-01T09:30:00Z"),
  lastUsedAt,
  revokedAt: null,
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getPrincipal.mockResolvedValue(principal);
  mocks.getOwnLogin.mockResolvedValue("ada.login");
  mocks.listTokens.mockResolvedValue([token("t1", "laptop", new Date("2026-01-02T10:00:00Z"))]);
});

const renderScreen = async () => render(await AppLayout({ children: await AccountPage() }));

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("Account screen", () => {
  it("has the link and title for a member and the own login read-only, without axe violation", async () => {
    const { container } = await renderScreen();

    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(nav).getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
    expect(
      within(screen.getByRole("banner")).getByText("Account", { selector: "p" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Login")).toHaveValue("ada.login");
    expect(screen.getByLabelText("Login")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Display name")).toHaveValue("Ada");
    expect(screen.getByRole("banner")).not.toHaveTextContent("ada.login");
    expect(await violations(container)).toEqual([]);
  });

  it("toasts a saved name and shows the error of a refused one", async () => {
    const user = userEvent.setup();
    const { container } = await renderScreen();

    mocks.changeDisplayNameAction.mockResolvedValueOnce({
      error: "This name is already taken",
      value: "Grace",
    });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("This name is already taken")).toBeInTheDocument();
    expect(screen.getByLabelText("Display name")).toHaveFocus();
    expect(screen.queryByText("Name saved")).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);

    mocks.changeDisplayNameAction.mockResolvedValueOnce({});
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Name saved")).toBeInTheDocument();
  });

  it("announces the revocations before the password submit and shows its errors", async () => {
    mocks.changePasswordAction.mockResolvedValue({
      errors: { currentPassword: "The current password is incorrect" },
    });
    const user = userEvent.setup();
    const { container } = await renderScreen();
    const submit = screen.getByRole("button", { name: "Change password" });

    expect(submit).toHaveAccessibleDescription(
      "Changing your password signs out your other sessions and revokes all your API tokens.",
    );
    await user.click(submit);
    expect(await screen.findByText("The current password is incorrect")).toBeInTheDocument();
    expect(screen.getByLabelText("Current password")).toHaveFocus();
    expect(await violations(container)).toEqual([]);
  });

  it("lists each token with scope, creation date and last use", async () => {
    mocks.listTokens.mockResolvedValue([
      token("t1", "laptop", new Date("2026-01-02T10:00:00Z")),
      token("t2", "ci"),
    ]);
    await renderScreen();

    const used = screen.getByRole("listitem", { name: "laptop" });
    for (const text of ["Read only", "Jan 1, 2026, 9:30 AM UTC", "Jan 2, 2026, 10:00 AM UTC"]) {
      expect(used).toHaveTextContent(text);
    }
    expect(screen.getByRole("listitem", { name: "ci" })).toHaveTextContent("Never");
  });

  it("shows the empty state", async () => {
    mocks.listTokens.mockResolvedValue([]);
    const { container } = await renderScreen();
    expect(screen.getByText("No tokens yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("creates a token, shows it once with Copy", async () => {
    mocks.createTokenAction.mockResolvedValue({ token: "kb_plaintext" });
    const user = userEvent.setup();
    const { container, unmount } = await renderScreen();

    await user.type(screen.getByLabelText("Token name"), "ci");
    await user.click(screen.getByRole("radio", { name: "Read only" }));
    await user.click(screen.getByRole("button", { name: "Create token" }));

    const field = await screen.findByLabelText("Token");
    expect(field).toHaveValue("kb_plaintext");
    expect(field).toHaveAccessibleDescription("You will not see this token again");
    const sent = mocks.createTokenAction.mock.calls[0]?.[0] as FormData;
    expect([sent.get("name"), sent.get("scope")]).toEqual(["ci", "read_only"]);
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe("kb_plaintext");
    expect(await violations(container)).toEqual([]);

    unmount();
    await renderScreen();
    expect(screen.queryByLabelText("Token")).not.toBeInTheDocument();
  });

  it("keeps the chosen scope after a refused name", async () => {
    mocks.createTokenAction.mockResolvedValueOnce({ error: "Use 1 to 60 characters" });
    mocks.createTokenAction.mockResolvedValue({ token: "kb_plaintext" });
    const user = userEvent.setup();
    await renderScreen();

    await user.click(screen.getByRole("radio", { name: "Read only" }));
    await user.click(screen.getByRole("button", { name: "Create token" }));
    await screen.findByText("Use 1 to 60 characters");
    expect(screen.getByRole("radio", { name: "Read only" })).toBeChecked();

    await user.type(screen.getByLabelText("Token name"), "ci");
    await user.click(screen.getByRole("button", { name: "Create token" }));
    await screen.findByLabelText("Token");
    const sent = mocks.createTokenAction.mock.lastCall?.[0] as FormData;
    expect(sent.get("scope")).toBe("read_only");
  });

  it("revokes only after a confirmation, in a dialog that returns the focus", async () => {
    const user = userEvent.setup();
    await renderScreen();
    const opener = screen.getByRole("button", { name: "Revoke" });

    await user.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Revoke this token?" });
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(await violations(dialog)).toEqual([]);
    await user.keyboard("{Escape}");
    expect(opener).toHaveFocus();
    expect(mocks.revokeTokenAction).not.toHaveBeenCalled();

    await user.click(opener);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke" }));
    expect(mocks.revokeTokenAction).toHaveBeenCalledExactlyOnceWith("t1");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "API tokens" })).toHaveFocus();
  });

  it("shows the four addresses, the bearer note and an MCP configuration", async () => {
    const { container } = await renderScreen();

    const urls = within(screen.getByRole("list", { name: "Addresses" })).getAllByRole("listitem");
    expect(urls.map((url) => url.textContent)).toEqual(
      ["api/consult", "api/manage", "mcp/consult", "mcp/manage"].map(
        (path) => `https://kb.example.test/${path}`,
      ),
    );
    expect(
      screen.getByText("Send the token in the header Authorization: Bearer <token>."),
    ).toBeInTheDocument();
    const config = JSON.parse(container.querySelector("pre")?.textContent ?? "");
    expect(config.mcpServers["knowledge-manage"]).toEqual({
      type: "http",
      url: "https://kb.example.test/mcp/manage",
      headers: { Authorization: "Bearer <token>" },
    });
  });
});
