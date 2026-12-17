// @vitest-environment jsdom
import { type MemberPrincipal, NotFoundError } from "@annex-hq/auth";
import type { Entry } from "@annex-hq/knowledge";
import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "../../layout";
import EntryNotFound from "./not-found";
import EntryPage from "./page";

// The services run on the server; the screen is tested on what they can return.
const { getEntry, getPrincipal, notFound } = vi.hoisted(() => ({
  getEntry: vi.fn(),
  getPrincipal: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@annex-hq/knowledge", () => ({ getEntry }));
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
