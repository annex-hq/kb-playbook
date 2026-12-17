// @vitest-environment jsdom
// The Accounts scenarios of "Accounts and access" on the rendered screen.
import type { InvitationSummary, MemberPrincipal, MemberSummary, Principal } from "@annex-hq/auth";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "../layout";
import AccountsPage from "./page";

// The actions and the database run on the server: here they are a state the screen reads again.
const server = vi.hoisted(() => ({
  principal: undefined as unknown,
  invitations: [] as unknown[],
  members: [] as unknown[],
}));
const link = "https://kb.example.test/invitation/abc";
vi.mock("./actions", () => ({
  createInvitationAction: async (data: FormData) => {
    server.invitations.push({
      id: "i1",
      profile: data.get("profile"),
      invitedBy: "Ada",
      createdAt: new Date("2026-01-01T09:30:00Z"),
      expiresAt: new Date("2026-01-04T09:30:00Z"),
    } as InvitationSummary);
    return { link };
  },
  revokeInvitationAction: vi.fn(),
  deactivateMemberAction: vi.fn(),
  reactivateMemberAction: vi.fn(),
  setInvitationValidityAction: vi.fn(),
}));
vi.mock("../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../lib/principal", () => ({ getPrincipal: async () => server.principal }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/accounts" }));
// The real rights rule in front of the rows.
vi.mock("@annex-hq/auth", async (importOriginal) => {
  const auth = await importOriginal<typeof import("@annex-hq/auth")>();
  return {
    ...auth,
    listInvitations: async (principal: Principal) => {
      auth.requireAdmin(principal);
      return [...server.invitations];
    },
    getInvitationValidityDays: async (principal: Principal) => {
      auth.requireAdmin(principal);
      return 3;
    },
    listMembers: async (principal: Principal) => {
      auth.requireAdmin(principal);
      return server.members;
    },
  };
});

const principal = (profile: "member" | "admin"): MemberPrincipal => ({
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile },
  credential: { kind: "session", sessionHash: "unused" },
});
const member = (userId: string, displayName: string): MemberSummary => ({
  userId,
  displayName,
  profile: "admin",
  active: true,
  createdAt: new Date("2026-01-01T09:30:00Z"),
});

beforeEach(() => {
  server.principal = principal("admin");
  server.invitations = [];
  server.members = [member("u1", "Ada"), member("u2", "Bob")];
});

const screenOf = async () => AppLayout({ children: await AccountsPage() });

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("Accounts screen", () => {
  it("S1: an admin invites with a profile, sees the link once and the pending invitation", async () => {
    const user = userEvent.setup();
    const view = render(await screenOf());
    await user.click(screen.getByRole("tab", { name: "Invitations" }));
    expect(screen.getByText("No pending invitations")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Admin" }));
    await user.click(screen.getByRole("button", { name: "Invite a member" }));

    const field = await screen.findByLabelText("Invitation link");
    expect(field).toHaveValue(link);
    // What the revalidation of the action does: the page renders again.
    view.rerender(await screenOf());
    const revoke = screen.getByRole("button", { name: "Revoke" });
    const row = revoke.closest("li") as HTMLElement;
    expect(row).toHaveTextContent("Admin");
    expect(row).toHaveTextContent("Ada");
    expect(await violations(view.container)).toEqual([]);

    view.unmount();
    render(await screenOf());
    await user.click(screen.getByRole("tab", { name: "Invitations" }));
    expect(screen.queryByLabelText("Invitation link")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revoke" })).toBeInTheDocument();
  });

  it("S15: an admin has no button on their own row of the members, without axe violation", async () => {
    const { container } = render(await screenOf());

    const row = (name: string) => screen.getByRole("listitem", { name });
    expect(within(row("Ada")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(row("Bob")).getByRole("button", { name: "Deactivate" })).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("S18: a member sees no access and no Accounts link, without axe violation", async () => {
    server.principal = principal("member");
    const user = userEvent.setup();

    const { container } = render(await screenOf());

    expect(
      screen.getByRole("heading", { name: "You do not have access to this page" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Accounts" })).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.queryByRole("link", { name: "Accounts" })).not.toBeInTheDocument();
  });
});
