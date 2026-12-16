// @vitest-environment jsdom
import type { InvitationSummary, MemberPrincipal, Principal } from "@annex-hq/auth";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../../messages/en";
import AppLayout from "../layout";
import AccountsPage from "./page";

// The actions and the database run on the server; the screen is tested on what they can return.
const { createInvitationAction, revokeInvitationAction, getPrincipal, list, pathname } = vi.hoisted(
  () => ({
    createInvitationAction: vi.fn(),
    revokeInvitationAction: vi.fn(),
    getPrincipal: vi.fn(),
    list: vi.fn(),
    pathname: vi.fn(),
  }),
);
vi.mock("./actions", () => ({ createInvitationAction, revokeInvitationAction }));
vi.mock("../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../lib/principal", () => ({ getPrincipal }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: pathname }));
// The real rights rule in front of canned rows.
vi.mock("@annex-hq/auth", async (importOriginal) => {
  const auth = await importOriginal<typeof import("@annex-hq/auth")>();
  return {
    ...auth,
    listInvitations: async (principal: Principal) => {
      auth.requireAdmin(principal);
      return list();
    },
  };
});

const principal = (profile: "member" | "admin"): MemberPrincipal => ({
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile },
  credential: { kind: "session" },
});

const invitation: InvitationSummary = {
  id: "i1",
  profile: "admin",
  invitedBy: "Grace",
  createdAt: new Date("2026-01-01T09:30:00Z"),
  expiresAt: new Date("2026-01-04T09:30:00Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  getPrincipal.mockResolvedValue(principal("admin"));
  list.mockReturnValue([invitation]);
  pathname.mockReturnValue("/accounts");
});

const screenOf = async () => AppLayout({ children: await AccountsPage() });

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("Accounts for an admin", () => {
  it("has the Accounts link, the screen title and the pending rows, without axe violation", async () => {
    const { container } = render(await screenOf());

    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(nav).getByRole("link", { name: "Accounts" })).toHaveAttribute(
      "href",
      "/accounts",
    );
    expect(
      within(screen.getByRole("banner")).getByText("Accounts", { selector: "p" }),
    ).toBeVisible();
    expect(screen.getByRole("radio", { name: "Member" })).toBeChecked();
    const row = screen.getByRole("listitem", {
      name: (_name, element) => element.textContent?.includes("Grace") ?? false,
    });
    for (const text of ["Admin", "Grace", "Jan 1, 2026, 9:30 AM UTC", "Jan 4, 2026, 9:30 AM UTC"]) {
      expect(row).toHaveTextContent(text);
    }
    expect(within(row).getByRole("button", { name: "Revoke" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Invitation link")).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("shows the empty state", async () => {
    list.mockReturnValue([]);
    const { container } = render(await screenOf());
    expect(screen.getByText("No pending invitations")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("invites with the chosen profile, shows the link once and copies it", async () => {
    const link = "https://kb.example.test/invitation/abc";
    createInvitationAction.mockResolvedValue({ link });
    const user = userEvent.setup();
    const { container, unmount } = render(await screenOf());

    await user.click(screen.getByRole("radio", { name: "Admin" }));
    await user.click(screen.getByRole("button", { name: "Invite a member" }));

    expect(await screen.findByLabelText("Invitation link")).toHaveValue(link);
    expect(createInvitationAction.mock.calls[0]?.[0].get("profile")).toBe("admin");
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe(link);
    expect(await screen.findByText(messages.linkCopied)).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);

    unmount();
    render(await screenOf());
    expect(screen.queryByLabelText("Invitation link")).not.toBeInTheDocument();
  });

  it("revokes only after a confirmation, in a dialog that traps and returns the focus", async () => {
    const user = userEvent.setup();
    render(await screenOf());
    const opener = screen.getByRole("button", { name: "Revoke" });

    await user.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Revoke this invitation?" });
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    const confirm = within(dialog).getByRole("button", { name: "Revoke" });
    expect(cancel).toHaveFocus();
    await user.tab();
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
    expect(await violations(dialog)).toEqual([]);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(revokeInvitationAction).not.toHaveBeenCalled();

    await user.click(opener);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Revoke" }));
    expect(revokeInvitationAction).toHaveBeenCalledExactlyOnceWith("i1");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Invitations" })).toHaveFocus();
  });
});

describe("Accounts for a member", () => {
  it("says there is no access and shows no Accounts link, in the bar or in the drawer", async () => {
    getPrincipal.mockResolvedValue(principal("member"));
    const user = userEvent.setup();
    const { container } = render(await screenOf());

    expect(
      screen.getByRole("heading", { name: "You do not have access to this page" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invite a member" })).not.toBeInTheDocument();
    expect(screen.queryByText("Grace")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Accounts" })).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.queryByRole("link", { name: "Accounts" })).not.toBeInTheDocument();
  });
});
