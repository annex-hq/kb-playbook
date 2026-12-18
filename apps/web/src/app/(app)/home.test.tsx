// @vitest-environment jsdom
import type { MemberPrincipal } from "@annex-hq/auth";
import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "./layout";
import Home from "./page";

// The services run on the server; the screen is tested on what they can return.
const { listEntries, getPrincipal } = vi.hoisted(() => ({
  listEntries: vi.fn(),
  getPrincipal: vi.fn(),
}));
vi.mock("@annex-hq/knowledge", () => ({ listEntries }));
vi.mock("../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../lib/principal", () => ({ getPrincipal }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/" }));

const principal: MemberPrincipal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

beforeEach(() => {
  vi.clearAllMocks();
  getPrincipal.mockResolvedValue(principal);
});

const renderScreen = async () =>
  render(await AppLayout({ children: await Home({ searchParams: Promise.resolve({}) }) }));

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("home", () => {
  it("says there is no entry yet and offers to create one, without axe violation", async () => {
    listEntries.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    const { container } = await renderScreen();

    expect(screen.getByText("No entries yet")).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByRole("link")).toHaveAttribute(
      "href",
      "/new-entry",
    );
    expect(await violations(container)).toEqual([]);
  });

  it("says that an entry was deleted, and takes the flag off the address", async () => {
    listEntries.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
    window.history.replaceState(null, "", "/?deleted=1");
    render(await Home({ searchParams: Promise.resolve({ deleted: "1" }) }));
    expect(await screen.findByText("Entry deleted")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("links the visible entries in the order of the service, without axe violation", async () => {
    listEntries.mockResolvedValue({
      items: ["alpha", "beta"].map((slug) => ({
        slug,
        title: `Title ${slug}`,
        summary: `About ${slug}`,
        tags: [],
        status: "draft" as const,
        private: true,
        updatedAt: new Date("2026-01-01"),
        verifiedAt: new Date("2026-01-01"),
        authorName: "Ada",
      })),
      total: 2,
      limit: 100,
      offset: 0,
    });
    const { container } = await renderScreen();

    expect(listEntries).toHaveBeenCalledWith(principal);
    const links = within(screen.getByRole("main")).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Title alpha", "/entries/alpha"],
      ["Title beta", "/entries/beta"],
    ]);
    expect(screen.queryByText("No entries yet")).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
});
