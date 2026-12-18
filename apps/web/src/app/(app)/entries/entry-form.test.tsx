// @vitest-environment jsdom
import type { MemberPrincipal } from "@annex-hq/auth";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { Component, type ReactNode } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import AppLayout from "../layout";
import NewEntryPage from "../new-entry/page";
import { EntryForm } from "./EntryForm";
import { newEntryForm } from "./form-state";

// The action runs on the server; the form is tested on the states it can return.
const { createEntryAction, updateEntryAction, getPrincipal } = vi.hoisted(() => ({
  createEntryAction: vi.fn(),
  updateEntryAction: vi.fn(),
  getPrincipal: vi.fn(),
}));
vi.mock("./actions", () => ({ createEntryAction, updateEntryAction }));
vi.mock("../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../lib/principal", () => ({ getPrincipal }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: vi.fn(),
  usePathname: () => "/new-entry",
}));

const principal: MemberPrincipal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

beforeEach(() => {
  vi.clearAllMocks();
  getPrincipal.mockResolvedValue(principal);
});

const renderScreen = async () => render(await AppLayout({ children: <NewEntryPage /> }));

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

const field = (label: string) => screen.getByLabelText(label);
const submit = () => userEvent.click(screen.getByRole("button", { name: "Create entry" }));

describe("creation form", () => {
  it("shows every field, the required ones first, with its title and no axe violation", async () => {
    const { container } = await renderScreen();

    const controls = [...container.querySelectorAll("form input, form textarea, form select")];
    expect(controls.map((control) => control.getAttribute("name"))).toEqual([
      "title",
      "slug",
      "summary",
      "appliesWhen",
      "rule",
      "rationale",
      "tags",
      "notAppliesWhen",
      "alternatives",
      "body",
      "status",
      "private",
    ]);
    expect(
      within(screen.getByRole("banner")).getByText("New entry", { selector: "p" }),
    ).toBeInTheDocument();
    const status = field("Status");
    expect(status).toHaveValue("draft");
    expect(
      within(status)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Draft", "Active", "Obsolete"]);
    expect(await violations(container)).toEqual([]);
  });

  it("fills the slug from the title until the member edits it", async () => {
    const user = userEvent.setup();
    await renderScreen();

    await user.type(field("Title"), "Gérer l'env");
    expect(field("Slug")).toHaveValue("gerer-l-env");

    await user.clear(field("Slug"));
    await user.type(field("Slug"), "mine");
    await user.type(field("Title"), " again");
    expect(field("Slug")).toHaveValue("mine");
  });

  it("says who sees the entry, according to the Private switch", async () => {
    await renderScreen();
    const control = screen.getByRole("switch", { name: "Private" });
    expect(control).toBeChecked();
    expect(control).toHaveAccessibleDescription("Only you can see this entry");

    await userEvent.click(control);
    expect(control).not.toBeChecked();
    expect(control).toHaveAccessibleDescription("All members can see and edit this entry");
  });

  it.each([
    ["Title", 200],
    ["Slug", 120],
    ["Summary", 300],
    ["Applies when", 500],
    ["Not applies when", 500],
    ["Rule", 5000],
    ["Rationale", 5000],
    ["Alternatives", 5000],
    ["Body", 20000],
  ])("counts %s from 80% of %i", async (label, limit) => {
    await renderScreen();
    const type = (length: number) =>
      fireEvent.change(field(label), { target: { value: "a".repeat(length) } });

    type(limit * 0.8 - 1);
    expect(screen.queryByText(`${limit * 0.8 - 1}/${limit}`)).not.toBeInTheDocument();
    type(limit * 0.8);
    expect(screen.getByText(`${limit * 0.8}/${limit}`)).toBeInTheDocument();
  });

  it("counts an emoji and a line break as one character", async () => {
    await renderScreen();
    fireEvent.change(field("Summary"), { target: { value: `${"😀".repeat(239)}\n` } });
    expect(screen.getByText("240/300")).toBeInTheDocument();
  });

  it("keeps the typed values on errors, shows a summary and focuses the first error", async () => {
    createEntryAction.mockImplementation(async () => ({
      errors: { summary: "Enter a summary", rule: "Enter the rule" },
      values: newEntryForm.values,
    }));
    const user = userEvent.setup();
    const { container } = await renderScreen();

    await user.type(field("Title"), "Env");
    await user.type(field("Body"), "Some text");
    await user.selectOptions(field("Status"), "active");
    await user.click(screen.getByRole("switch", { name: "Private" }));
    await submit();

    expect(await screen.findByText("Enter a summary")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Check the fields in error");
    expect(field("Summary")).toHaveFocus();
    expect(field("Summary")).toHaveAccessibleDescription("Enter a summary");
    expect(field("Rule")).toHaveAccessibleDescription("Enter the rule");
    expect(field("Title")).toHaveValue("Env");
    expect(field("Slug")).toHaveValue("env");
    expect(field("Body")).toHaveValue("Some text");
    expect(field("Status")).toHaveValue("active");
    expect(screen.getByRole("switch", { name: "Private" })).not.toBeChecked();
    const data: FormData = createEntryAction.mock.calls[0]?.[1];
    expect(data.get("status")).toBe("active");
    expect(data.has("private")).toBe(false);
    expect(await violations(container)).toEqual([]);
  });
});

const tab = (label: string, name: "Write" | "Preview") =>
  within(screen.getByRole("tablist", { name: `${label} editor` })).getByRole("tab", { name });

describe("Markdown fields", () => {
  it.each(["Rule", "Rationale", "Alternatives", "Body"])(
    "previews %s and keeps its text across the tabs",
    async (label) => {
      const user = userEvent.setup();
      const { container } = await renderScreen();

      await user.type(field(label), "**bold** text");
      await user.click(tab(label, "Preview"));
      expect(tab(label, "Preview")).toHaveAttribute("aria-selected", "true");
      const preview = screen.getByRole("tabpanel", { name: "Preview" });
      expect(within(preview).getByText("bold").tagName).toBe("STRONG");
      expect(field(label)).not.toBeVisible();
      expect(await violations(container)).toEqual([]);

      await user.keyboard("{ArrowLeft}");
      expect(tab(label, "Write")).toHaveFocus();
      expect(field(label)).toBeVisible();
      expect(field(label)).toHaveValue("**bold** text");
    },
  );

  it("submits the text of a field left on Preview, and shows its field again on an error", async () => {
    createEntryAction.mockImplementation(async (_state, data: FormData) => ({
      errors: { rule: "Enter the rule" },
      values: { ...newEntryForm.values, rule: String(data.get("rule")) },
    }));
    const user = userEvent.setup();
    await renderScreen();

    await user.type(field("Rule"), "Kept");
    await user.type(field("Body"), "Also kept");
    await user.click(tab("Rule", "Preview"));
    await user.click(tab("Body", "Preview"));
    await submit();

    expect(await screen.findByText("Enter the rule")).toBeInTheDocument();
    const data: FormData = createEntryAction.mock.calls[0]?.[1];
    expect(data.get("rule")).toBe("Kept");
    expect(data.get("body")).toBe("Also kept");
    expect(tab("Rule", "Write")).toHaveAttribute("aria-selected", "true");
    expect(field("Rule")).toHaveFocus();
    expect(tab("Body", "Preview")).toHaveAttribute("aria-selected", "true");
  });
});

/** Whether the browser would prompt before closing or reloading the tab. */
const prompts = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

const homeLink = () =>
  within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", {
    name: "Home",
  });

/** Records the clicks and submits that reach the page, and keeps jsdom from navigating. */
function reached(type: "click" | "submit") {
  const listener = vi.fn((event: Event) => event.preventDefault());
  document.addEventListener(type, listener);
  onTestFinished(() => document.removeEventListener(type, listener));
  return () =>
    listener.mock.calls.filter(([event]) =>
      type === "submit" ? true : (event.target as Element).closest("a"),
    ).length;
}

describe("unsaved input", () => {
  it("leaves an untouched form without any warning", async () => {
    const added = vi.spyOn(window, "addEventListener");
    const followed = reached("click");
    await renderScreen();

    await userEvent.click(homeLink());

    expect(followed()).toBe(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(added.mock.calls.map(([type]) => type)).not.toContain("beforeunload");
    expect(prompts()).toBe(false);
    added.mockRestore();
  });

  it("registers the browser prompt only while the form differs from what it loaded", async () => {
    const user = userEvent.setup();
    await renderScreen();

    await user.type(field("Title"), "a");
    expect(prompts()).toBe(true);
    await user.clear(field("Title"));
    expect(prompts()).toBe(false);
    await user.click(screen.getByRole("switch", { name: "Private" }));
    expect(prompts()).toBe(true);
    await user.click(screen.getByRole("switch", { name: "Private" }));
    expect(prompts()).toBe(false);
  });

  it("asks before following a link, and stays with the values or leaves", async () => {
    const user = userEvent.setup();
    const followed = reached("click");
    await renderScreen();
    await user.type(field("Rule"), "Unsaved");

    await user.click(homeLink());
    expect(screen.getByRole("dialog", { name: "Leave without saving?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stay" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(followed()).toBe(0);
    expect(field("Rule")).toHaveValue("Unsaved");

    await user.click(homeLink());
    await user.click(screen.getByRole("button", { name: "Leave" }));
    expect(followed()).toBe(1);
    // The choice is made: the browser does not ask a second time.
    expect(prompts()).toBe(false);
  });

  it("asks on the logo, a drawer link and a link of the preview", async () => {
    const user = userEvent.setup();
    const followed = reached("click");
    await renderScreen();
    fireEvent.input(field("Body"), { target: { value: "[out](https://example.com)" } });
    await user.click(tab("Body", "Preview"));
    const stay = () => user.click(screen.getByRole("button", { name: "Stay" }));

    await user.click(screen.getByRole("link", { name: "out" }));
    await stay();
    await user.click(screen.getByRole("link", { name: "Knowledge base" }));
    await stay();
    await user.click(screen.getByRole("button", { name: "Menu" }));
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    await user.click(within(drawer).getByRole("link", { name: "Account" }));
    expect(screen.getByRole("dialog", { name: "Leave without saving?" })).toBeInTheDocument();
    await stay();
    expect(followed()).toBe(0);
  });

  it("asks before signing out", async () => {
    const user = userEvent.setup();
    const submitted = reached("submit");
    await renderScreen();
    await user.type(field("Title"), "Unsaved");

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await user.click(screen.getByRole("button", { name: "Stay" }));
    expect(submitted()).toBe(0);

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await user.click(screen.getByRole("button", { name: "Leave" }));
    expect(submitted()).toBe(1);
  });

  it("does not warn while the entry is saved, and warns again if it is refused", async () => {
    let answer: (state: unknown) => void = () => {};
    createEntryAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const user = userEvent.setup();
    await renderScreen();
    await user.type(field("Title"), "Env");

    await submit();
    expect(prompts()).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await act(async () => answer({ errors: { slug: "Taken" }, values: newEntryForm.values }));
    expect(prompts()).toBe(true);
  });
});

/** Catches what a screen throws, as the boundaries of Next do. */
class Boundary extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return <p>caught {(this.state.error as Error).message}</p>;
  }
}

describe("save that fails", () => {
  const failed = "The save failed. Your text is still here: try to save it again.";

  it("keeps the form, its values and its warning, says so, and can be retried", async () => {
    // What the client gets when the network is down or the action throws on the server.
    createEntryAction.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    const { container } = await renderScreen();
    await user.type(field("Title"), "Env");
    await user.type(field("Rule"), "Long text");
    await user.selectOptions(field("Status"), "active");

    await submit();

    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent(failed);
    expect(banner.parentElement).toHaveFocus();
    expect(field("Title")).toHaveValue("Env");
    expect(field("Slug")).toHaveValue("env");
    expect(field("Rule")).toHaveValue("Long text");
    expect(field("Status")).toHaveValue("active");
    expect(prompts()).toBe(true);
    expect(await violations(container)).toEqual([]);

    await submit();
    expect(createEntryAction).toHaveBeenCalledTimes(2);
    expect(createEntryAction.mock.calls[1]?.[1].get("rule")).toBe("Long text");
    expect(field("Rule")).toHaveValue("Long text");
  });

  it("keeps the text of an edited entry", async () => {
    updateEntryAction.mockRejectedValue(new Error("database down"));
    const user = userEvent.setup();
    render(
      <EntryForm
        entry={{
          slug: "env",
          values: { ...newEntryForm.values, title: "Env" },
          updatedAt: "2026-01-01T00:00:00.000Z",
          canMakePrivate: true,
        }}
      />,
    );
    await user.type(field("Body"), "Added");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(failed);
    expect(field("Body")).toHaveValue("Added");
    expect(prompts()).toBe(true);
  });

  it("lets the redirect of a successful save through", async () => {
    createEntryAction.mockImplementation(async () =>
      // The real one: the mock above only replaces what the screens call.
      (await vi.importActual<typeof import("next/navigation")>("next/navigation")).redirect("/x"),
    );
    // React reports what a boundary catches.
    const silenced = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => silenced.mockRestore());
    render(
      <Boundary>
        <EntryForm />
      </Boundary>,
    );

    await submit();

    expect(await screen.findByText("caught NEXT_REDIRECT")).toBeInTheDocument();
  });
});
