// @vitest-environment jsdom
import type { InvitationSummary, MemberPrincipal, MemberSummary, Principal } from "@annex-hq/auth";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../../messages/en";
import AppLayout from "../layout";
import AccountsPage from "./page";

// The actions and the database run on the server; the screen is tested on what they can return.
const {
  createInvitationAction,
  revokeInvitationAction,
  deactivateMemberAction,
  reactivateMemberAction,
  setInvitationValidityAction,
  getPrincipal,
  list,
  memberList,
  pathname,
} = vi.hoisted(() => ({
  createInvitationAction: vi.fn(),
  revokeInvitationAction: vi.fn(),
  deactivateMemberAction: vi.fn(),
  reactivateMemberAction: vi.fn(),
  setInvitationValidityAction: vi.fn(),
  getPrincipal: vi.fn(),
  list: vi.fn(),
  memberList: vi.fn(),
  pathname: vi.fn(),
}));
vi.mock("./actions", () => ({
  createInvitationAction,
  revokeInvitationAction,
  deactivateMemberAction,
  reactivateMemberAction,
  setInvitationValidityAction,
}));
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
    getInvitationValidityDays: async (principal: Principal) => {
      auth.requireAdmin(principal);
      return 3;
    },
    listMembers: async (principal: Principal) => {
      auth.requireAdmin(principal);
      return memberList();
    },
  };
});

const principal = (profile: "member" | "admin"): MemberPrincipal => ({
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile },
  credential: { kind: "session", sessionHash: "unused" },
});

const invitation: InvitationSummary = {
  id: "i1",
  profile: "admin",
  invitedBy: "Grace",
  createdAt: new Date("2026-01-01T09:30:00Z"),
  expiresAt: new Date("2026-01-04T09:30:00Z"),
};

const member = (
  userId: string,
  displayName: string,
  { profile = "member", active = true }: Partial<MemberSummary> = {},
): MemberSummary => ({
  userId,
  displayName,
  profile,
  active,
  createdAt: new Date("2026-01-01T09:30:00Z"),
});

beforeEach(() => {
  vi.clearAllMocks();
  getPrincipal.mockResolvedValue(principal("admin"));
  list.mockReturnValue([invitation]);
  memberList.mockReturnValue([
    member("u1", "Ada", { profile: "admin" }),
    member("u2", "Bob"),
    member("u3", "Cleo", { active: false }),
  ]);
  pathname.mockReturnValue("/accounts");
});

const screenOf = async () => AppLayout({ children: await AccountsPage() });

/** The screen on its Invitations tab. */
async function renderInvitations() {
  const view = render(await screenOf());
  await userEvent.click(screen.getByRole("tab", { name: "Invitations" }));
  return view;
}

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("Accounts for an admin", () => {
  it("has the Accounts link, the screen title and the pending rows, without axe violation", async () => {
    const { container } = await renderInvitations();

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
    const { container } = await renderInvitations();
    expect(screen.getByText("No pending invitations")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("invites with the chosen profile, shows the link once and copies it", async () => {
    const link = "https://kb.example.test/invitation/abc";
    createInvitationAction.mockResolvedValue({ link });
    const user = userEvent.setup();
    const { container, unmount } = await renderInvitations();

    await user.click(screen.getByRole("radio", { name: "Admin" }));
    await user.click(screen.getByRole("button", { name: "Invite a member" }));

    expect(await screen.findByLabelText("Invitation link")).toHaveValue(link);
    expect(createInvitationAction.mock.calls[0]?.[0].get("profile")).toBe("admin");
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe(link);
    expect(await screen.findByText(messages.linkCopied)).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);

    unmount();
    await renderInvitations();
    expect(screen.queryByLabelText("Invitation link")).not.toBeInTheDocument();
  });

  it("revokes only after a confirmation, in a dialog that traps and returns the focus", async () => {
    const user = userEvent.setup();
    await renderInvitations();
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

describe("Link validity", () => {
  it("shows the stored days, saves another value and says so", async () => {
    setInvitationValidityAction.mockResolvedValue({});
    const user = userEvent.setup();
    const { container } = await renderInvitations();
    const field = screen.getByLabelText(messages.linkValidityLabel);
    expect(field).toHaveValue(3);

    await user.clear(field);
    await user.type(field, "10");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(messages.linkValiditySaved)).toBeInTheDocument();
    expect(setInvitationValidityAction.mock.calls[0]?.[1].get("days")).toBe("10");
    expect(await violations(container)).toEqual([]);
  });

  it("shows a refused value under its field and focuses it", async () => {
    const error = messages.linkValidityInvalid(30);
    setInvitationValidityAction.mockResolvedValue({ error, value: "99" });
    const user = userEvent.setup();
    const { container } = await renderInvitations();

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(error)).toBeInTheDocument();
    const field = screen.getByLabelText(messages.linkValidityLabel);
    expect(field).toHaveValue(99);
    expect(field).toHaveFocus();
    expect(screen.queryByText(messages.linkValiditySaved)).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
});

describe("Members tab", () => {
  const row = (name: string) => screen.getByRole("listitem", { name });

  it("is the default of two tabs, operated by keyboard", async () => {
    const user = userEvent.setup();
    render(await screenOf());
    const [members, invitations] = screen.getAllByRole("tab");

    expect(members).toHaveAccessibleName("Members");
    expect(members).toHaveAttribute("aria-selected", "true");
    expect(members).toHaveClass("border-b-4");
    expect(invitations).not.toHaveClass("border-b-4");
    expect(screen.queryByRole("button", { name: "Invite a member" })).not.toBeInTheDocument();

    members?.focus();
    await user.keyboard("{ArrowRight}");
    expect(invitations).toHaveFocus();
    expect(invitations).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Invite a member" })).toBeVisible();
    expect(screen.queryByRole("listitem", { name: "Bob" })).not.toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(members).toHaveFocus();
    await user.keyboard("{End}");
    expect(invitations).toHaveFocus();
    await user.keyboard("{Home}");
    expect(members).toHaveFocus();
  });

  it("lists name, profile, date and state, with no button on the own row, without axe violation", async () => {
    const { container } = render(await screenOf());

    for (const text of ["Ada", "Admin", "Jan 1, 2026, 9:30 AM UTC"]) {
      expect(row("Ada")).toHaveTextContent(text);
    }
    expect(within(row("Ada")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(row("Bob")).getByRole("button")).toHaveAccessibleName("Deactivate");
    expect(row("Bob")).not.toHaveTextContent("Deactivated");
    expect(within(row("Cleo")).getByRole("button")).toHaveAccessibleName("Reactivate");
    expect(within(row("Cleo")).getByText("Deactivated")).toBeVisible();
    // No control changes a profile: the only controls of the panel are these buttons.
    const panel = within(screen.getByRole("tabpanel"));
    expect(panel.getAllByRole("button")).toHaveLength(2);
    for (const role of ["combobox", "radio", "checkbox", "textbox", "switch", "link"]) {
      expect(panel.queryByRole(role)).not.toBeInTheDocument();
    }
    expect(await violations(container)).toEqual([]);
  });

  it("deactivates only after a confirmation that names the member", async () => {
    const user = userEvent.setup();
    render(await screenOf());
    const opener = within(row("Bob")).getByRole("button", { name: "Deactivate" });

    await user.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Deactivate this account?" });
    expect(dialog).toHaveTextContent(
      "Bob will no longer be able to sign in or use their tokens. Their entries and history are kept. You can reactivate the account at any time.",
    );
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(await violations(dialog)).toEqual([]);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(deactivateMemberAction).not.toHaveBeenCalled();

    await user.click(opener);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Deactivate" }),
    );
    expect(deactivateMemberAction).toHaveBeenCalledExactlyOnceWith("u2");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it("reactivates without a dialog", async () => {
    const user = userEvent.setup();
    render(await screenOf());

    await user.click(within(row("Cleo")).getByRole("button", { name: "Reactivate" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(reactivateMemberAction).toHaveBeenCalledExactlyOnceWith("u3");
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
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invite a member" })).not.toBeInTheDocument();
    expect(screen.queryByText("Grace")).not.toBeInTheDocument();
    expect(screen.queryByText("Bob")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Accounts" })).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.queryByRole("link", { name: "Accounts" })).not.toBeInTheDocument();
  });
});
