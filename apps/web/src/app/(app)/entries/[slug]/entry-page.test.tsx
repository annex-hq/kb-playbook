// @vitest-environment jsdom
import { type MemberPrincipal, NotFoundError } from "@annex-hq/auth";
import type { Entry } from "@annex-hq/knowledge";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "../../layout";
import EntryNotFound from "./not-found";
import EntryPage from "./page";

// The services run on the server; the screen is tested on what they can return.
const { getEntry, getPrincipal, notFound, verifyEntryAction, deleteEntryAction } = vi.hoisted(
  () => ({
    verifyEntryAction: vi.fn(),
    deleteEntryAction: vi.fn(),
    getEntry: vi.fn(),
    getPrincipal: vi.fn(),
    notFound: vi.fn(() => {
      throw new Error("NEXT_NOT_FOUND");
    }),
  }),
);
vi.mock("@annex-hq/knowledge", () => ({ getEntry }));
vi.mock("../actions", () => ({ verifyEntryAction, deleteEntryAction }));
vi.mock("../../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../../lib/principal", () => ({ getPrincipal }));
vi.mock("next/navigation", () => ({
  notFound,
  redirect: vi.fn(),
  usePathname: () => "/entries/env",
}));

const principal: MemberPrincipal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

const entry: Entry = {
  id: "e1",
  slug: "env",
  authorId: "u2",
  authorName: "Grace",
  private: true,
  status: "draft",
  title: "Environment variables",
  summary: "When reading a variable",
  tags: [],
  appliesWhen: "A variable is read",
  notAppliesWhen: "Never",
  rule: "Validate it\nonce",
  rationale: "One place fails",
  alternatives: "Read it anywhere",
  body: "**Details**",
  verifiedAt: new Date("2026-01-01T09:30:00Z"),
  createdAt: new Date("2026-01-01T09:30:00Z"),
  updatedAt: new Date("2026-01-01T09:30:00Z"),
  notVerifiedDays: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  getPrincipal.mockResolvedValue(principal);
  getEntry.mockResolvedValue(entry);
});

const page = (created?: string) =>
  EntryPage({
    params: Promise.resolve({ slug: "env" }),
    searchParams: Promise.resolve(created ? { created } : {}),
  });
const renderScreen = async (created?: string) =>
  render(await AppLayout({ children: await page(created) }));

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

const headings = () =>
  screen.queryAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

describe("entry page", () => {
  it("shows the title, badges, owner, verification date and every section, without axe violation", async () => {
    const { container } = await renderScreen();

    expect(getEntry).toHaveBeenCalledWith(principal, "env");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Environment variables");
    const article = within(screen.getByRole("article"));
    expect(article.getByText("Draft")).toBeInTheDocument();
    expect(article.getByText("Private")).toBeInTheDocument();
    expect(article.getByText("Grace")).toBeInTheDocument();
    expect(article.getByText("Jan 1, 2026, 9:30 AM UTC")).toBeInTheDocument();
    expect(headings()).toEqual([
      "Rule",
      "Rationale",
      "Applies when",
      "Not applies when",
      "Alternatives",
      "Body",
    ]);
    const rule = article.getByText(/Validate it/);
    expect(rule.textContent).toBe("Validate it\nonce");
    expect(article.getByText("Details").tagName).toBe("STRONG");
    expect(
      within(screen.getByRole("banner")).getByText("Entry", { selector: "p" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Entry created")).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it.each([
    ["Rule", "rule"],
    ["Rationale", "rationale"],
    ["Alternatives", "alternatives"],
    ["Body", "body"],
  ])("renders %s as GFM, with its table and its code block", async (label, field) => {
    getEntry.mockResolvedValue({
      ...entry,
      [field]: "| a |\n| --- |\n| 1 |\n\n```\ncode\n```",
    });
    const { container } = await renderScreen();
    const section = screen.getByRole("heading", { name: label }).closest("section") as HTMLElement;
    expect(within(section).getByRole("table")).toBeInTheDocument();
    expect(section.querySelector("pre > code")).toHaveTextContent("code");
    expect(await violations(container)).toEqual([]);
  });

  it.each([
    ["draft", "Draft"],
    ["active", "Active"],
    ["deprecated", "Obsolete"],
  ])("labels the status %s %s", async (status, label) => {
    getEntry.mockResolvedValue({ ...entry, status });
    await renderScreen();
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("shows no Private badge on a shared entry and no empty optional section", async () => {
    getEntry.mockResolvedValue({
      ...entry,
      private: false,
      notAppliesWhen: null,
      alternatives: null,
      body: null,
    });
    await renderScreen();
    expect(screen.queryByText("Private")).not.toBeInTheDocument();
    expect(headings()).toEqual(["Rule", "Rationale", "Applies when"]);
  });

  it("says that the entry was created, and takes the flag off the address", async () => {
    window.history.replaceState(null, "", "/entries/env?created=1");
    await renderScreen("1");
    expect(await screen.findByText("Entry created")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("offers to edit the entry", async () => {
    await renderScreen();
    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/entries/env/edit");
  });

  it("offers to read the history", async () => {
    await renderScreen();
    expect(screen.getByRole("link", { name: "History" })).toHaveAttribute(
      "href",
      "/entries/env/history",
    );
  });

  it("says that the entry was saved, and takes the flag off the address", async () => {
    window.history.replaceState(null, "", "/entries/env?saved=1");
    render(
      await EntryPage({
        params: Promise.resolve({ slug: "env" }),
        searchParams: Promise.resolve({ saved: "1" }),
      }),
    );
    expect(await screen.findByText("Entry saved")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("answers a missing or hidden entry with the Entry not found screen", async () => {
    getEntry.mockRejectedValue(new NotFoundError("Entry not found"));
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");

    const { container } = render(await AppLayout({ children: <EntryNotFound /> }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Entry not found");
    expect(await violations(container)).toEqual([]);
  });
});

describe("entry actions", () => {
  const toggle = () => screen.getByRole("button", { name: "More actions" });
  const button = (name: string) => screen.getByRole("button", { name });

  it.each(["draft", "active", "deprecated"])(
    "says on a %s entry since when it is not verified",
    async (status) => {
      getEntry.mockResolvedValue({ ...entry, status, notVerifiedDays: 181 });
      const { container } = await renderScreen();
      const notice = screen.getByText("Not verified for 181 days");
      expect(notice.querySelector("svg")).toBeInTheDocument();
      expect(await violations(container)).toEqual([]);
    },
  );

  it("shows no notice on a verified entry", async () => {
    await renderScreen();
    expect(screen.queryByText(/Not verified/)).not.toBeInTheDocument();
  });

  it("opens the menu from the keyboard, closes it with Escape and gives focus back", async () => {
    const user = userEvent.setup();
    const { container } = await renderScreen();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    const menu = document.getElementById(toggle().getAttribute("aria-controls") as string);
    expect(menu).toHaveClass("hidden", "tablet:flex");
    expect(toggle()).toHaveClass("tablet:hidden");

    toggle().focus();
    await user.keyboard("{Enter}");
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(menu).not.toHaveClass("hidden");
    expect(await violations(container)).toEqual([]);
    await user.tab();
    expect(screen.getByRole("link", { name: "Edit" })).toHaveFocus();
    await user.tab();
    expect(button("Mark as verified")).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(toggle()).toHaveFocus();
  });

  it("closes the menu when the member points elsewhere", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await user.click(toggle());
    await user.click(screen.getByRole("heading", { level: 1 }));
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("marks as verified without asking, closing the menu", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await user.click(toggle());
    await user.click(button("Mark as verified"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(verifyEntryAction).toHaveBeenCalledWith("env");
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(toggle()).toHaveFocus();
  });

  it("repeats the title before deleting; cancel deletes nothing and gives focus back", async () => {
    const user = userEvent.setup();
    const { baseElement } = await renderScreen();
    await user.click(toggle());
    await user.click(button("Delete"));
    const dialog = screen.getByRole("dialog", { name: "Delete this entry?" });
    expect(dialog).toHaveTextContent('"Environment variables" will be permanently deleted.');
    // The dialog is outside the landmarks of the page, as a dialog may be.
    expect(await violations(baseElement.querySelector('[role="dialog"]') as Element)).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(deleteEntryAction).not.toHaveBeenCalled();
    expect(button("Delete")).toHaveFocus();
    expect(toggle()).toHaveAttribute("aria-expanded", "true");

    await user.keyboard("{Enter}{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button("Delete")).toHaveFocus();
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
  });

  it("deletes once confirmed", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await user.click(button("Delete"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(deleteEntryAction).toHaveBeenCalledWith("env");
  });

  it("says that the entry was verified, again on a second verification", async () => {
    const verified = () =>
      EntryPage({
        params: Promise.resolve({ slug: "env" }),
        searchParams: Promise.resolve({ verified: "1" }),
      });
    vi.useFakeTimers();
    try {
      const { rerender } = render(await verified());
      expect(screen.getByText("Entry marked as verified")).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(4000));
      expect(screen.queryByText("Entry marked as verified")).not.toBeInTheDocument();

      getEntry.mockResolvedValue({ ...entry, verifiedAt: new Date("2026-02-01T00:00:00Z") });
      rerender(await verified());
      expect(screen.getByText("Entry marked as verified")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
