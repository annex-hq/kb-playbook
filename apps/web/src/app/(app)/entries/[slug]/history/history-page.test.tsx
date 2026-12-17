// @vitest-environment jsdom
import { type MemberPrincipal, NotFoundError } from "@annex-hq/auth";
import type { HistoryLine } from "@annex-hq/knowledge";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "../../../layout";
import HistoryError from "./error";
import EntryHistoryPage from "./page";

// The services run on the server; the screen is tested on what they can return.
const { getEntryHistory, getPrincipal, notFound, loadHistoryAction, refresh } = vi.hoisted(() => ({
  getEntryHistory: vi.fn(),
  getPrincipal: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  loadHistoryAction: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@annex-hq/knowledge", () => ({ getEntryHistory }));
vi.mock("../../actions", () => ({ loadHistoryAction }));
vi.mock("../../../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../../../lib/principal", () => ({ getPrincipal }));
vi.mock("next/navigation", () => ({
  notFound,
  redirect: vi.fn(),
  usePathname: () => "/entries/env/history",
  useRouter: () => ({ refresh }),
}));

const principal: MemberPrincipal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

const line = (id: number, values: Partial<HistoryLine> = {}): HistoryLine => ({
  id,
  createdAt: new Date("2026-01-01T09:30:00Z"),
  userName: "Ada",
  action: "update",
  fields: ["rule"],
  ...values,
});

beforeEach(() => {
  vi.clearAllMocks();
  getPrincipal.mockResolvedValue(principal);
  getEntryHistory.mockResolvedValue({ lines: [line(1)], hasMore: false });
});

const page = () => EntryHistoryPage({ params: Promise.resolve({ slug: "env" }) });
const renderScreen = async () => render(await AppLayout({ children: await page() }));

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

const lines = () => within(screen.getByRole("main")).queryAllByRole("listitem");
const loadMore = () => screen.queryByRole("button", { name: "Load more" });

describe("history page", () => {
  it("shows date, name, action and field labels, in the order received, without axe violation", async () => {
    getEntryHistory.mockResolvedValue({
      lines: [
        line(3, { userName: "Grace", fields: ["verifiedAt"] }),
        line(2, { fields: ["appliesWhen", "private"] }),
        line(1, { action: "create", fields: [] }),
      ],
      hasMore: false,
    });
    const { container } = await renderScreen();

    expect(getEntryHistory).toHaveBeenCalledWith(principal, "env");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("History");
    expect(
      within(screen.getByRole("banner")).getByText("History", { selector: "p" }),
    ).toBeInTheDocument();
    expect(lines().map((item) => item.textContent)).toEqual([
      "Jan 1, 2026, 9:30 AM UTCGrace · UpdatedChanged: Last verified",
      "Jan 1, 2026, 9:30 AM UTCAda · UpdatedChanged: Applies when, Private",
      "Jan 1, 2026, 9:30 AM UTCAda · Created",
    ]);
    expect(screen.getByRole("link", { name: "Back to the entry" })).toHaveAttribute(
      "href",
      "/entries/env",
    );
    expect(loadMore()).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("adds the older lines with Load more, after the last line shown", async () => {
    const user = userEvent.setup();
    getEntryHistory.mockResolvedValue({ lines: [line(3), line(2)], hasMore: true });
    loadHistoryAction.mockResolvedValue({
      lines: [line(1, { action: "create", fields: [] })],
      hasMore: false,
    });
    await renderScreen();

    await user.click(loadMore() as HTMLElement);
    expect(loadHistoryAction).toHaveBeenCalledWith("env", 2);
    expect(lines()).toHaveLength(3);
    expect(lines()[2]).toHaveTextContent("Created");
    expect(loadMore()).not.toBeInTheDocument();
  });

  it("shows a banner when loading more fails, and Retry loads again", async () => {
    const user = userEvent.setup();
    getEntryHistory.mockResolvedValue({ lines: [line(2)], hasMore: true });
    loadHistoryAction.mockRejectedValueOnce(new Error("offline"));
    loadHistoryAction.mockResolvedValue({ lines: [line(1)], hasMore: false });
    const { container } = await renderScreen();

    await user.click(loadMore() as HTMLElement);
    expect(screen.getByRole("alert")).toHaveTextContent("The history could not be loaded");
    expect(lines()).toHaveLength(1);
    expect(await violations(container)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(lines()).toHaveLength(2);
  });

  it("renders the page again when the entry is gone at Load more", async () => {
    const user = userEvent.setup();
    getEntryHistory.mockResolvedValue({ lines: [line(2)], hasMore: true });
    loadHistoryAction.mockResolvedValue(null);
    await renderScreen();

    await user.click(loadMore() as HTMLElement);
    expect(refresh).toHaveBeenCalled();
  });

  it("answers a missing or hidden entry with Entry not found", async () => {
    getEntryHistory.mockRejectedValue(new NotFoundError("Entry not found"));
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("shows a banner with Retry when the history cannot be read", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    const { container } = render(await AppLayout({ children: <HistoryError retry={retry} /> }));
    expect(screen.getByRole("alert")).toHaveTextContent("The history could not be loaded");
    expect(await violations(container)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalled();
  });
});
