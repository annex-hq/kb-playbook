// @vitest-environment jsdom
import type { MemberPrincipal } from "@annex-hq/auth";
import type { EntrySummary } from "@annex-hq/knowledge";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "./layout";
import Home from "./page";

// The services run on the server; the screen is tested on what they can return.
const { listEntries, getPrincipal, loadEntriesAction, push } = vi.hoisted(() => ({
  listEntries: vi.fn(),
  getPrincipal: vi.fn(),
  loadEntriesAction: vi.fn(),
  push: vi.fn(),
}));
vi.mock("@annex-hq/knowledge", () => ({ listEntries }));
vi.mock("./entries/actions", () => ({ loadEntriesAction }));
vi.mock("../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../lib/principal", () => ({ getPrincipal }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/",
  useRouter: () => ({ push }),
}));

const principal: MemberPrincipal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

const entry = (slug: string, values: Partial<EntrySummary> = {}): EntrySummary => ({
  slug,
  title: `Title ${slug}`,
  summary: `About ${slug}`,
  tags: [],
  status: "active",
  private: false,
  updatedAt: new Date("2026-01-01T09:30:00Z"),
  verifiedAt: new Date("2026-01-01T09:30:00Z"),
  authorName: "Ada",
  ...values,
});

const page = (items: EntrySummary[], total = items.length, offset = 0) => ({
  items,
  total,
  limit: 100,
  offset,
});

const entries = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => entry(`e${String(from + index).padStart(3, "0")}`));

/** The options of the first page with no filter. */
const firstPage = {
  query: "",
  status: undefined,
  tag: "",
  notVerifiedSinceDays: undefined,
  sort: undefined,
  order: undefined,
  limit: 100,
  offset: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  getPrincipal.mockResolvedValue(principal);
});

afterEach(() => {
  vi.useRealTimers();
});

const renderScreen = async (params: Record<string, string> = {}) =>
  render(await AppLayout({ children: await Home({ searchParams: Promise.resolve(params) }) }));

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

const cards = () => within(screen.getByRole("main")).queryAllByRole("heading", { level: 2 });
const loadMore = () => screen.queryByRole("button", { name: "Load more" });

describe("home", () => {
  it("says there is no entry yet and offers to create one, without axe violation", async () => {
    listEntries.mockResolvedValue(page([]));
    const { container } = await renderScreen();

    expect(listEntries).toHaveBeenCalledTimes(1);
    expect(screen.getByText("No entries yet")).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByRole("link")).toHaveAttribute(
      "href",
      "/new-entry",
    );
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("says there is no entry yet when filters are set but nothing is visible at all", async () => {
    listEntries.mockResolvedValue(page([]));
    await renderScreen({ q: "postgres" });

    expect(listEntries).toHaveBeenLastCalledWith(principal, { limit: 1 });
    expect(screen.getByText("No entries yet")).toBeInTheDocument();
    expect(screen.queryByText("No entry matches")).not.toBeInTheDocument();
  });

  it("says no entry matches and offers to clear the filters, when entries exist (S11)", async () => {
    listEntries.mockResolvedValueOnce(page([])).mockResolvedValueOnce(page([entry("a")], 3));
    const { container } = await renderScreen({ q: "zzz", tag: "ci" });

    expect(screen.getByText("No entry matches")).toBeInTheDocument();
    expect(screen.queryByText("No entries yet")).not.toBeInTheDocument();
    const clear = within(screen.getByRole("main")).getAllByRole("link", { name: "Clear filters" });
    expect(clear.length).toBeGreaterThan(0);
    for (const link of clear) expect(link).toHaveAttribute("href", "/");
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("zzz");
    expect(await violations(container)).toEqual([]);
  });

  it("says that an entry was deleted, and takes the flag off the address", async () => {
    listEntries.mockResolvedValue(page([]));
    window.history.replaceState(null, "", "/?deleted=1");
    render(await Home({ searchParams: Promise.resolve({ deleted: "1" }) }));
    expect(await screen.findByText("Entry deleted")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("shows the R5 fields as cards in the order of the service, without axe violation (S1)", async () => {
    listEntries.mockResolvedValue(
      page([
        entry("alpha", {
          title: "Alpha practice with a long title that is never cut",
          summary: "Why alpha",
          tags: ["postgres", "ci"],
          status: "draft",
          private: true,
          authorName: "Ada",
        }),
        entry("beta", { status: "deprecated", authorName: "Grace" }),
      ]),
    );
    const { container } = await renderScreen();

    // No sort asked: the service's default, title A–Z, applies.
    expect(listEntries).toHaveBeenCalledWith(principal, firstPage);
    expect(
      cards().map((card) => [
        card.textContent,
        within(card).getByRole("link").getAttribute("href"),
      ]),
    ).toEqual([
      ["Alpha practice with a long title that is never cut", "/entries/alpha"],
      ["Title beta", "/entries/beta"],
    ]);
    const [alpha, beta] = within(screen.getByRole("main")).getAllByRole("listitem");
    expect(alpha).toHaveTextContent(
      "Why alphaDraftPrivateOwnerAdaUpdatedJan 1, 2026, 9:30 AM UTCTagspostgres, ci",
    );
    expect(within(alpha as HTMLElement).getByText("Why alpha")).toHaveClass("line-clamp-2");
    expect(beta).toHaveTextContent("ObsoleteOwnerGrace");
    expect(beta).not.toHaveTextContent("Private");
    expect(screen.getByText("2 of 2")).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByText("No entries yet")).not.toBeInTheDocument();
    expect(loadMore()).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("sends the search, filters and sort of the address to the service (R12)", async () => {
    listEntries.mockResolvedValue(page([entry("a")]));
    await renderScreen({
      q: "env ci",
      status: "active",
      tag: "Postgres",
      notVerified: "1",
      sort: "status",
      order: "desc",
    });

    expect(listEntries).toHaveBeenCalledWith(principal, {
      query: "env ci",
      status: "active",
      tag: "Postgres",
      notVerifiedSinceDays: 180,
      sort: "status",
      order: "desc",
      limit: 100,
      offset: 0,
    });
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("env ci");
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveValue("active");
    expect(screen.getByRole("textbox", { name: "Tag" })).toHaveValue("Postgres");
    expect(
      screen.getByRole("switch", { name: /Not verified for more than 180 days/ }),
    ).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("status");
    expect(screen.getByRole("combobox", { name: "Order" })).toHaveValue("desc");
  });

  it("ignores an invalid parameter and applies the others (S12)", async () => {
    listEntries.mockResolvedValue(page([entry("a")]));
    await renderScreen({ status: "nope", tag: "postgres", sort: "rank", notVerified: "yes" });

    expect(listEntries).toHaveBeenCalledWith(principal, { ...firstPage, tag: "postgres" });
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveValue("");
    expect(cards()).toHaveLength(1);
  });

  it("applies the typed search after a 300 ms pause, in the address (R11)", async () => {
    vi.useFakeTimers();
    listEntries.mockResolvedValue(page([entry("a")]));
    await renderScreen({ status: "active" });
    const search = screen.getByRole("searchbox", { name: "Search" });

    fireEvent.change(search, { target: { value: "en" } });
    act(() => vi.advanceTimersByTime(200));
    fireEvent.change(search, { target: { value: "env" } });
    act(() => vi.advanceTimersByTime(299));
    expect(push).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/?q=env&status=active", { scroll: false });

    fireEvent.change(screen.getByRole("textbox", { name: "Tag" }), { target: { value: "ci" } });
    act(() => vi.advanceTimersByTime(300));
    expect(push).toHaveBeenLastCalledWith("/?q=env&status=active&tag=ci", { scroll: false });
  });

  it("applies the status, the not-verified switch and the sort at once (R11, R12)", async () => {
    const user = userEvent.setup();
    listEntries.mockResolvedValue(page([entry("a")]));
    await renderScreen({ tag: "ci" });

    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "deprecated");
    expect(push).toHaveBeenLastCalledWith("/?status=deprecated&tag=ci", { scroll: false });
    await user.click(screen.getByRole("switch", { name: /Not verified for more than 180 days/ }));
    expect(push).toHaveBeenLastCalledWith("/?status=deprecated&tag=ci&notVerified=1", {
      scroll: false,
    });
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "updatedAt");
    await user.selectOptions(screen.getByRole("combobox", { name: "Order" }), "desc");
    expect(push).toHaveBeenLastCalledWith(
      "/?status=deprecated&tag=ci&notVerified=1&sort=updatedAt&order=desc",
      { scroll: false },
    );
  });

  it("keeps a chosen filter while the list it asked for is not rendered yet", async () => {
    vi.useFakeTimers();
    listEntries.mockResolvedValue(page([entry("a")]));
    await renderScreen();
    const status = screen.getByRole("combobox", { name: "Status" });
    const stale = screen.getByRole("switch", { name: /Not verified/ });

    fireEvent.change(status, { target: { value: "active" } });
    fireEvent.click(stale);
    expect(status).toHaveValue("active");
    expect(stale).toBeChecked();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
      target: { value: "env" },
    });
    act(() => vi.advanceTimersByTime(300));
    expect(push).toHaveBeenLastCalledWith("/?q=env&status=active&notVerified=1", {
      scroll: false,
    });
  });

  it("puts the filters in a disclosure counting the active ones, with Clear filters", async () => {
    const user = userEvent.setup();
    listEntries.mockResolvedValue(page([entry("a")]));
    await renderScreen({ q: "env", status: "draft", notVerified: "1" });

    const toggle = screen.getByRole("button", { name: "Filters (2)" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const panel = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(panel).toHaveClass("hidden", "desktop:flex");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveClass("hidden");
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/");
  });

  it("highlights the words in title and summary as text, never as HTML (R4, S16)", async () => {
    listEntries.mockResolvedValue(
      page([entry("em", { title: "Avoid <em>x in titles", summary: "Never write <EM>X" })]),
    );
    const { container } = await renderScreen({ q: "<em>x" });

    const [card] = within(screen.getByRole("main")).getAllByRole("listitem");
    const marks = (card as HTMLElement).querySelectorAll("mark");
    expect([...marks].map((mark) => mark.textContent)).toEqual(["<em>x", "<EM>X"]);
    expect(card?.querySelector("em")).toBeNull();
    expect(cards()[0]).toHaveTextContent("Avoid <em>x in titles");
    expect(await violations(container)).toEqual([]);
  });

  it("lists a card matched in its body without any highlight (R13, S4)", async () => {
    listEntries.mockResolvedValue(page([entry("db", { title: "Database", summary: "Pick one" })]));
    await renderScreen({ q: "postgres" });

    expect(cards().map((card) => card.textContent)).toEqual(["Database"]);
    expect(screen.getByRole("main").querySelector("mark")).toBeNull();
  });

  it("shows 100 of 150 and appends the next 50 with Load more (R9, R14, S14)", async () => {
    const user = userEvent.setup();
    listEntries.mockResolvedValue(page(entries(0, 100), 150));
    loadEntriesAction.mockResolvedValue(page(entries(100, 50), 150, 100));
    await renderScreen({ tag: "ci" });

    expect(cards()).toHaveLength(100);
    expect(screen.getByText("100 of 150")).toHaveAttribute("aria-live", "polite");
    await user.click(loadMore() as HTMLElement);

    expect(loadEntriesAction).toHaveBeenCalledWith(
      {
        q: "",
        status: undefined,
        tag: "ci",
        notVerified: false,
        sort: undefined,
        order: undefined,
      },
      100,
    );
    expect(cards()).toHaveLength(150);
    expect(cards()[100]).toHaveTextContent("Title e100");
    expect(screen.getByText("150 of 150")).toBeInTheDocument();
    expect(loadMore()).not.toBeInTheDocument();
  });

  it("keeps the 100 cards and shows a Retry banner when Load more fails (S14)", async () => {
    const user = userEvent.setup();
    listEntries.mockResolvedValue(page(entries(0, 100), 150));
    loadEntriesAction.mockRejectedValueOnce(new Error("offline"));
    loadEntriesAction.mockResolvedValue(page(entries(100, 50), 150, 100));
    const { container } = await renderScreen();

    await user.click(loadMore() as HTMLElement);
    expect(screen.getByRole("alert")).toHaveTextContent("The entries could not be loaded");
    expect(cards()).toHaveLength(100);
    expect(screen.getByText("100 of 150")).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(cards()).toHaveLength(150);
  });
});
