// @vitest-environment jsdom
import { type MemberPrincipal, NotFoundError } from "@annex-hq/auth";
import type { EditableEntry } from "@annex-hq/knowledge";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "../../../layout";
import { entryFormValues } from "../../form-state";
import EditEntryPage from "./page";

// The services and the action run on the server; the screen is tested on what they can return.
const { getEntryForEdit, getPrincipal, updateEntryAction, notFound } = vi.hoisted(() => ({
  getEntryForEdit: vi.fn(),
  getPrincipal: vi.fn(),
  updateEntryAction: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@annex-hq/knowledge", () => ({ getEntryForEdit }));
vi.mock("../../actions", () => ({ createEntryAction: vi.fn(), updateEntryAction }));
vi.mock("../../../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../../../lib/principal", () => ({ getPrincipal }));
vi.mock("next/navigation", () => ({
  notFound,
  redirect: vi.fn(),
  usePathname: () => "/entries/env/edit",
}));

const principal: MemberPrincipal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

const entry: EditableEntry = {
  id: "e1",
  slug: "env",
  authorId: "u1",
  authorName: "Ada",
  private: false,
  status: "active",
  title: "Environment variables",
  summary: "When reading a variable",
  tags: ["next", "env"],
  appliesWhen: "A variable is read",
  notAppliesWhen: null,
  rule: "Validate it once",
  rationale: "One place fails",
  alternatives: null,
  body: "**Details**",
  verifiedAt: new Date("2026-01-01T09:30:00Z"),
  createdAt: new Date("2026-01-01T09:30:00Z"),
  updatedAt: new Date("2026-01-01T09:30:00.123Z"),
  notVerifiedDays: null,
  canMakePrivate: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  getPrincipal.mockResolvedValue(principal);
  getEntryForEdit.mockResolvedValue(entry);
});
afterEach(() => vi.unstubAllGlobals());

const page = () => EditEntryPage({ params: Promise.resolve({ slug: "env" }) });
const renderScreen = async () => render(await AppLayout({ children: await page() }));

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

const field = (label: string) => screen.getByLabelText(label);
const save = () => userEvent.click(screen.getByRole("button", { name: "Save" }));
const privateSwitch = () => screen.getByRole("switch", { name: "Private" });
const prompts = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
/** The action refusing with what was typed, as the server does. */
const refuse = (refusal: "changed" | "not_found") =>
  updateEntryAction.mockImplementation(async (_slug, _state, data: FormData) => ({
    errors: {},
    values: { ...entryFormValues(entry), title: String(data.get("title")) },
    refusal,
  }));

describe("edit form", () => {
  it("shows the stored values and a locked slug, without axe violation", async () => {
    const { container } = await renderScreen();

    expect(getEntryForEdit).toHaveBeenCalledWith(principal, "env");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Edit entry");
    expect(
      within(screen.getByRole("banner")).getByText("Edit entry", { selector: "p" }),
    ).toBeInTheDocument();
    expect(field("Title")).toHaveValue("Environment variables");
    expect(field("Tags")).toHaveValue("next, env");
    expect(field("Status")).toHaveValue("active");
    expect(field("Not applies when")).toHaveValue("");
    expect(field("Slug")).toHaveAttribute("readonly");
    expect(field("Slug")).toHaveAccessibleDescription("Cannot be changed");
    await userEvent.type(field("Title"), " again");
    expect(field("Slug")).toHaveValue("env");
    expect(privateSwitch()).toBeEnabled();
    expect(await violations(container)).toEqual([]);
  });

  it("disables the Private switch for a non-author of a shared entry", async () => {
    getEntryForEdit.mockResolvedValue({ ...entry, canMakePrivate: false });
    const { container } = await renderScreen();
    expect(privateSwitch()).toBeDisabled();
    expect(privateSwitch()).not.toBeChecked();
    expect(privateSwitch()).toHaveAccessibleDescription(
      "Only the original author can make this entry private",
    );
    expect(await violations(container)).toEqual([]);
  });

  it("submits the slug of the page and the date read", async () => {
    refuse("not_found");
    await renderScreen();
    await save();
    await screen.findByRole("alert");
    const [slug, , data] = updateEntryAction.mock.calls[0] as [string, unknown, FormData];
    expect(slug).toBe("env");
    expect(data.get("expectedUpdatedAt")).toBe("2026-01-01T09:30:00.123Z");
  });

  it("previews Markdown and warns before unsaved input is lost", async () => {
    const user = userEvent.setup();
    await renderScreen();
    expect(prompts()).toBe(false);

    const tabs = within(screen.getByRole("tablist", { name: "Body editor" }));
    await user.click(tabs.getByRole("tab", { name: "Preview" }));
    const preview = screen.getByRole("tabpanel", { name: "Preview" });
    expect(within(preview).getByText("Details").tagName).toBe("STRONG");

    await user.type(field("Title"), "!");
    expect(prompts()).toBe(true);
    await user.click(
      within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", {
        name: "Home",
      }),
    );
    expect(screen.getByRole("dialog", { name: "Leave without saving?" })).toBeInTheDocument();
  });

  it("keeps the values of a stale save, and reloads without warning", async () => {
    refuse("changed");
    const prompted: boolean[] = [];
    const reload = vi.fn(() => prompted.push(prompts()));
    const user = userEvent.setup();
    const { container } = await renderScreen();
    await user.type(field("Title"), "!");

    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This entry was changed by someone else. Reload it and retry.",
    );
    expect(screen.getByRole("alert").parentElement).toHaveFocus();
    expect(field("Title")).toHaveValue("Environment variables!");
    expect(prompts()).toBe(true);
    expect(await violations(container)).toEqual([]);

    vi.stubGlobal("location", { href: window.location.href, reload });
    await user.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(prompted).toEqual([false]);
  });

  it("says Entry not found over the typed values", async () => {
    refuse("not_found");
    await renderScreen();
    await userEvent.type(field("Title"), "!");
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Entry not found");
    expect(field("Title")).toHaveValue("Environment variables!");
  });

  it("focuses the first field in error", async () => {
    updateEntryAction.mockImplementation(async () => ({
      errors: { summary: "Enter a summary" },
      values: entryFormValues(entry),
    }));
    await renderScreen();
    await save();
    expect(await screen.findByText("Enter a summary")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Check the fields in error");
    expect(field("Summary")).toHaveFocus();
  });

  it("answers a missing or hidden entry with the Entry not found screen", async () => {
    getEntryForEdit.mockRejectedValue(new NotFoundError("Entry not found"));
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
