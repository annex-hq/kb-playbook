// @vitest-environment jsdom
import type { MemberPrincipal } from "@annex-hq/auth";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "../layout";
import NewEntryPage from "../new-entry/page";
import { newEntryForm } from "./form-state";

// The action runs on the server; the form is tested on the states it can return.
const { createEntryAction, getPrincipal } = vi.hoisted(() => ({
  createEntryAction: vi.fn(),
  getPrincipal: vi.fn(),
}));
vi.mock("./actions", () => ({ createEntryAction }));
vi.mock("../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../lib/principal", () => ({ getPrincipal }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/new-entry" }));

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
