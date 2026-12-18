// @vitest-environment jsdom
// The scenarios of the Entries feature on the screens, through the real form actions and services.
import {
  AuthenticationError,
  anonymous,
  type MemberPrincipal,
  type Principal,
} from "@annex-hq/auth";
import type { EntryInput } from "@annex-hq/knowledge";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import AppLayout from "../layout";
import NewEntryPage from "../new-entry/page";
import Home from "../page";
import EditEntryPage from "./[slug]/edit/page";
import EntryHistoryPage from "./[slug]/history/page";
import EntryNotFound from "./[slug]/not-found";
import EntryPage from "./[slug]/page";
import { createEntryAction } from "./actions";
import { newEntryForm } from "./form-state";

const server = vi.hoisted(() => {
  /** What Next throws to leave the current page. */
  class Redirect extends Error {
    constructor(readonly to: string) {
      super(`NEXT_REDIRECT ${to}`);
    }
  }
  return {
    Redirect,
    knowledge: undefined as unknown,
    principal: undefined as unknown,
    redirects: [] as string[],
  };
});

// The application's services are those of the test database.
vi.mock("@annex-hq/knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@annex-hq/knowledge")>();
  const onTestDatabase = Object.fromEntries(
    [
      "createEntry",
      "deleteEntry",
      "getEntry",
      "getEntryForEdit",
      "getEntryHistory",
      "listEntries",
      "updateEntry",
      "verifyEntry",
    ].map((name) => [
      name,
      (...args: unknown[]) =>
        (server.knowledge as Record<string, (...args: unknown[]) => unknown>)[name]?.(...args),
    ]),
  );
  return { ...real, ...onTestDatabase };
});
// The real server actions; a redirect is recorded and leaves the screen as it is.
vi.mock("./actions", async (importOriginal) => {
  const real = await importOriginal<typeof import("./actions")>();
  const followed =
    <A extends unknown[], R>(action: (...args: A) => Promise<R>, stay: (args: A) => unknown) =>
    async (...args: A) => {
      try {
        return await action(...args);
      } catch (error) {
        if (!(error instanceof server.Redirect)) throw error;
        server.redirects.push(error.to);
        return stay(args) as R;
      }
    };
  return {
    createEntryAction: followed(real.createEntryAction, ([state]) => state),
    updateEntryAction: followed(real.updateEntryAction, ([, state]) => state),
    verifyEntryAction: followed(real.verifyEntryAction, () => undefined),
    deleteEntryAction: followed(real.deleteEntryAction, () => undefined),
    loadHistoryAction: real.loadHistoryAction,
  };
});
vi.mock("../../(auth)/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("../../../lib/principal", () => ({ getPrincipal: async () => server.principal }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new server.Redirect(to);
  },
  usePathname: () => "/entries",
  useRouter: () => ({ refresh: vi.fn() }),
}));

const DAY_MS = 24 * 60 * 60 * 1000;
const start = new Date("2026-03-04T05:06:07.089Z");
let now = start;
const { knowledge, newMember, rename, deactivate, reset, close } = await createTestKnowledge({
  clock: () => now,
});
server.knowledge = knowledge;
afterAll(close);

let ada: MemberPrincipal;
let bob: MemberPrincipal;
beforeEach(async () => {
  now = start;
  await reset();
  server.redirects.length = 0;
  ada = await newMember("Ada");
  bob = await newMember("Bob");
  as(ada);
});

/** The signed-in member of the next requests. */
function as(principal: Principal) {
  server.principal = principal;
}

const required = {
  title: "Environment variables",
  summary: "When reading a variable",
  appliesWhen: "A variable is read",
  rule: "Validate it once",
  rationale: "One place fails",
};
const SLUG = "environment-variables";
const create = (values: Partial<EntryInput> = {}, principal: Principal = ada) =>
  knowledge.createEntry(principal, { ...required, ...values });
const read = (principal: Principal = ada) => knowledge.getEntry(principal, SLUG);
const history = async (principal: Principal = ada) =>
  (await knowledge.getEntryHistory(principal, SLUG)).lines;

/** Another save of the entry, behind the back of the open screen. */
async function change(values: { rule?: string; private?: boolean }, principal: Principal = ada) {
  const { updatedAt, tags, ...entry } = await read(principal);
  await knowledge.updateEntry(principal, SLUG, {
    ...entry,
    tags,
    expectedUpdatedAt: updatedAt,
    ...values,
  });
}

const params = (slug: string) => Promise.resolve({ slug });
const screens = {
  home: () => Home({ searchParams: Promise.resolve({}) }),
  creation: async () => <NewEntryPage />,
  entry: (slug = SLUG) => EntryPage({ params: params(slug), searchParams: Promise.resolve({}) }),
  edit: (slug = SLUG) => EditEntryPage({ params: params(slug) }),
  history: (slug = SLUG) => EntryHistoryPage({ params: params(slug) }),
};

async function show(page: Promise<React.ReactNode>) {
  cleanup();
  return render(await AppLayout({ children: await page }));
}

/** The screen a redirect to an entry that is not there leads to. */
async function expectNotFoundScreen(slug = SLUG) {
  await expect(screens.entry(slug)).rejects.toThrow("NEXT_NOT_FOUND");
  await show(Promise.resolve(<EntryNotFound />));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Entry not found");
}

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

const field = (label: string) => screen.getByLabelText(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const fillRequired = () => {
  type("Title", required.title);
  type("Summary", required.summary);
  type("Applies when", required.appliesWhen);
  type("Rule", required.rule);
  type("Rationale", required.rationale);
};
const main = () => within(screen.getByRole("main"));

/** The form data a creation form submits with those values. */
function formData(values: Partial<Record<keyof typeof newEntryForm.values, string>>) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ ...required, status: "draft", ...values })) {
    data.set(name, value);
  }
  data.set("private", "on");
  return data;
}

describe("creation", () => {
  it("S1: the form with the required fields only creates a private draft verified today, with one create line", async () => {
    const { container } = await show(screens.creation());
    expect(await violations(container)).toEqual([]);

    fillRequired();
    await press("Create entry");

    await waitFor(() => expect(server.redirects).toEqual([`/entries/${SLUG}?created=1`]));
    expect(await read()).toMatchObject({ private: true, status: "draft", verifiedAt: start });
    expect(await history()).toMatchObject([{ action: "create", fields: [], userName: "Ada" }]);
  });

  it("S2: a slug left empty is derived from the title", async () => {
    await expect(
      createEntryAction(newEntryForm, formData({ title: "Gérer les variables d'env", slug: "" })),
    ).resolves.toBe(newEntryForm);
    expect(server.redirects).toEqual(["/entries/gerer-les-variables-d-env?created=1"]);

    await show(screens.creation());
    type("Title", "Gérer les variables d'env");
    expect(field("Slug")).toHaveValue("gerer-les-variables-d-env");
  });

  it("S3: a title that gives no slug is refused with Enter a slug", async () => {
    await show(screens.creation());
    fillRequired();
    type("Title", "?! …");

    await press("Create entry");

    expect(await screen.findByText("Enter a slug")).toBeInTheDocument();
    expect(field("Slug")).toHaveAccessibleDescription("Enter a slug");
    expect(field("Title")).toHaveValue("?! …");
    expect(await knowledge.listEntries(ada)).toMatchObject({ items: [], total: 0 });
    expect(server.redirects).toEqual([]);
  });

  it("S4: the slug of another member's private entry is refused as taken", async () => {
    await create();
    as(bob);
    await show(screens.creation());
    fillRequired();

    await press("Create entry");

    expect(await screen.findByText("This slug is already used")).toBeInTheDocument();
    expect(field("Slug")).toHaveValue(SLUG);
    expect(await knowledge.listEntries(bob)).toMatchObject({ items: [], total: 0 });
  });

  it("S5: a field over its limit and an 11th tag are refused under their fields, writing nothing", async () => {
    await show(screens.creation());
    fillRequired();
    type("Summary", "a".repeat(301));
    type("Tags", Array.from({ length: 11 }, (_, index) => `t${index}`).join(","));

    await press("Create entry");

    expect(await screen.findByText("Use at most 300 characters")).toBeInTheDocument();
    expect(screen.getByText("Use at most 10 tags")).toBeInTheDocument();

    type("Summary", "a".repeat(300));
    type("Tags", "not ok");
    await press("Create entry");

    expect(
      await screen.findByText(
        "Each tag takes lowercase letters, digits and single hyphens, 40 characters at most",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Use at most 300 characters")).not.toBeInTheDocument();
    expect(await knowledge.listEntries(ada)).toMatchObject({ items: [], total: 0 });
    expect(server.redirects).toEqual([]);
  });
});

describe("editing", () => {
  it("S6: another member and an admin get Entry not found on every URL and action of a private entry", async () => {
    await create();
    const before = await read();
    for (const other of [bob, await newMember("Root", "admin")]) {
      as(other);
      for (const page of [screens.entry(), screens.edit(), screens.history()]) {
        await expect(page).rejects.toThrow("NEXT_NOT_FOUND");
      }
      await expectNotFoundScreen();
    }
    expect(await read()).toEqual(before);
    expect(await history()).toHaveLength(1);
  });

  it.each(["Mark as verified", "Delete"])(
    "S6: %s from a page opened before the entry became private leads to Entry not found",
    async (action) => {
      await create({ private: false });
      as(bob);
      await show(screens.entry());
      await change({ private: true });
      const before = await read();

      await press(action);
      if (action === "Delete") {
        await userEvent.click(
          within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }),
        );
      }

      await waitFor(() => expect(server.redirects).toEqual([`/entries/${SLUG}`]));
      await expectNotFoundScreen();
      expect(await read()).toEqual(before);
    },
  );

  it("S7: a member saves a shared entry of someone else; the author stays and one update line names the fields", async () => {
    await create({ private: false });
    as(bob);
    const { container } = await show(screens.edit());
    expect(await violations(container)).toEqual([]);

    type("Rule", "Bob's rule");
    type("Summary", "Bob's summary");
    await press("Save");

    await waitFor(() => expect(server.redirects).toEqual([`/entries/${SLUG}?saved=1`]));
    expect(await read()).toMatchObject({ rule: "Bob's rule", authorName: "Ada" });
    const [update, ...older] = await history();
    expect(older).toMatchObject([{ action: "create" }]);
    expect(update).toMatchObject({ action: "update", userName: "Bob" });
    expect([...(update?.fields ?? [])].sort()).toEqual(["rule", "summary"]);
  });

  it("S8: the Private switch is locked for a non-author, even after editing, and open to the author", async () => {
    await create({ private: false });
    as(bob);
    await change({ rule: "Bob's" }, bob);
    await show(screens.edit());
    const toggle = () => screen.getByRole("switch", { name: "Private" });
    expect(toggle()).toBeDisabled();
    expect(toggle()).toHaveAccessibleDescription(
      "Only the original author can make this entry private",
    );

    // A forged submission, with the switch the screen keeps disabled.
    toggle().removeAttribute("disabled");
    fireEvent.click(toggle());
    await press("Save");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only the original author can make this entry private",
    );
    expect(await read()).toMatchObject({ private: false });
    expect(server.redirects).toEqual([]);

    as(ada);
    await show(screens.edit());
    await userEvent.click(toggle());
    await press("Save");
    await waitFor(() => expect(server.redirects).toEqual([`/entries/${SLUG}?saved=1`]));
    expect(await read()).toMatchObject({ private: true });
  });

  it("S9: a second save from a stale form is refused and the typed values stay", async () => {
    await create();
    await show(screens.edit());
    await change({ rule: "Theirs" });

    type("Rule", "Mine");
    await press("Save");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This entry was changed by someone else. Reload it and retry.",
    );
    expect(field("Rule")).toHaveValue("Mine");
    await press("Save");
    expect(await screen.findByRole("alert")).toHaveTextContent("changed by someone else");
    expect(field("Rule")).toHaveValue("Mine");
    expect(await read()).toMatchObject({ rule: "Theirs" });
    expect(await history()).toHaveLength(2);
    expect(server.redirects).toEqual([]);
  });

  it("S10: a save without change writes nothing", async () => {
    await create({ tags: ["env", "next"], body: "a\nb", status: "active" });
    const before = await read();
    const lines = await history();
    now = new Date(start.getTime() + DAY_MS);
    await show(screens.edit());

    await press("Save");

    await waitFor(() => expect(server.redirects).toEqual([`/entries/${SLUG}?saved=1`]));
    expect(await read()).toEqual(before);
    expect(await history()).toEqual(lines);
  });

  it.each(["deleted", "made private"])(
    "S11: a save on an entry %s meanwhile shows Entry not found and keeps the values",
    async (fate) => {
      await create({ private: false });
      as(bob);
      await show(screens.edit());
      if (fate === "deleted") await knowledge.deleteEntry(ada, SLUG);
      else await change({ private: true });

      type("Rule", "Mine");
      await press("Save");

      expect(await screen.findByRole("alert")).toHaveTextContent("Entry not found");
      expect(field("Rule")).toHaveValue("Mine");
      expect(field("Title")).toHaveValue(required.title);
      expect(server.redirects).toEqual([]);
    },
  );
});

describe("entry actions", () => {
  it("S12: Mark as verified on a stale page moves the verification date only and adds a line", async () => {
    await create({ private: false });
    as(bob);
    await show(screens.entry());
    await change({ rule: "Newer" });
    const before = await read();
    now = new Date(start.getTime() + DAY_MS);

    await press("Mark as verified");

    await waitFor(() => expect(server.redirects).toEqual([`/entries/${SLUG}?verified=1`]));
    expect(await read()).toEqual({ ...before, verifiedAt: now });
    const lines = await history();
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({
      action: "update",
      fields: ["verifiedAt"],
      userName: "Bob",
    });
  });

  it("S13: no notice 180 days after the verification, Not verified for 181 days at 181", async () => {
    await create();

    now = new Date(start.getTime() + 180 * DAY_MS);
    await show(screens.entry());
    expect(screen.queryByText(/Not verified/)).not.toBeInTheDocument();

    now = new Date(start.getTime() + 181 * DAY_MS);
    const { container } = await show(screens.entry());
    expect(screen.getByText("Not verified for 181 days")).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it("S14: Delete asks to confirm, then the entry is gone; a second deletion gives Entry not found", async () => {
    await create();
    await show(screens.entry());
    await press("Delete");
    const dialog = () => within(screen.getByRole("dialog", { name: "Delete this entry?" }));
    await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(await read()).toMatchObject({ slug: SLUG });

    await press("Delete");
    await userEvent.click(dialog().getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(server.redirects).toEqual(["/?deleted=1"]));
    expect(await knowledge.listEntries(ada)).toMatchObject({ items: [], total: 0 });

    // The page left open in another tab: its Delete once more.
    server.redirects.length = 0;
    await userEvent.click(dialog().getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(server.redirects).toEqual([`/entries/${SLUG}`]));
    await expectNotFoundScreen();
  });
});

describe("history and owner", () => {
  it("S15: the history of 150 lines shows 100 lines, then 50 more", async () => {
    await create();
    for (let write = 1; write < 150; write += 1) await knowledge.verifyEntry(ada, SLUG);
    const { container } = await show(screens.history());
    // Counted in the DOM: a query by role is slow on this many elements.
    const shown = () => container.querySelectorAll("main li").length;
    expect(shown()).toBe(100);

    fireEvent.click(screen.getByText("Load more"));

    await waitFor(() => expect(shown()).toBe(150));
    expect(screen.queryByText("Load more")).not.toBeInTheDocument();
    expect(container.querySelector("main li:last-child")).toHaveTextContent("Created");
  });

  it("S16: a renamed member appears under their new name in the history and as owner", async () => {
    await create({ private: false });
    await rename(ada.member.userId, "Ada Lovelace");
    as(bob);

    await show(screens.entry());
    expect(main().getByText("Ada Lovelace")).toBeInTheDocument();

    const { container } = await show(screens.history());
    expect(main().getByText("Ada Lovelace")).toBeInTheDocument();
    expect(main().queryByText("Ada")).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
});

describe("who may not", () => {
  it.each(["an anonymous caller", "a deactivated member"])(
    "S17: %s is refused every screen and form action",
    async (caller) => {
      await create({ private: false });
      const before = await read(bob);
      if (caller === "a deactivated member") await deactivate(ada.member.userId);
      else as(anonymous);

      // The creation screen reads nothing: the layout of the signed-in pages closes it.
      if (caller === "an anonymous caller") {
        await expect(show(screens.creation())).rejects.toMatchObject({ to: "/sign-in" });
      }
      for (const page of [screens.home(), screens.entry(), screens.edit(), screens.history()]) {
        await expect(page).rejects.toBeInstanceOf(AuthenticationError);
      }
      const actions = await import("./actions");
      const data = formData({ slug: "another" });
      data.set("expectedUpdatedAt", before.updatedAt.toISOString());
      for (const call of [
        () => actions.createEntryAction(newEntryForm, data),
        () => actions.updateEntryAction(SLUG, newEntryForm, data),
        () => actions.verifyEntryAction(SLUG),
        () => actions.deleteEntryAction(SLUG),
        () => actions.loadHistoryAction(SLUG, 1000),
      ]) {
        await expect(call()).rejects.toBeInstanceOf(AuthenticationError);
      }
      expect(await read(bob)).toEqual(before);
      expect((await knowledge.listEntries(bob)).items).toHaveLength(1);
      expect(server.redirects).toEqual([]);
    },
  );
});

describe("home page", () => {
  it("S18: says No entries yet, then lists the visible titles A to Z, never another's private one", async () => {
    await create({ title: "Secret of Bob" }, bob);
    const empty = await show(screens.home());
    expect(screen.getByText("No entries yet")).toBeInTheDocument();
    expect(screen.queryByText("Secret of Bob")).not.toBeInTheDocument();
    expect(await violations(empty.container)).toEqual([]);

    await create({ title: "Zebra" });
    await create({ title: "mango", private: false }, bob);
    await create({ title: "Apple" });
    const { container } = await show(screens.home());

    expect(
      main()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Apple", "mango", "Zebra"]);
    expect(screen.queryByText("No entries yet")).not.toBeInTheDocument();
    expect(screen.queryByText("Secret of Bob")).not.toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
});

const hostile = [
  '<script>window.hacked = true</script><img src="https://evil.example/raw.png" onerror="window.hacked = true">',
  '<iframe src="https://evil.example/frame"></iframe><a href="javascript:window.hacked=true">raw link</a>',
  "[bad link](javascript:window.hacked=true)",
  "![external](https://evil.example/pixel.png)",
  "[![linked](https://evil.example/badge.png)](javascript:window.hacked=true)",
].join("\n\n");

/** Nothing in `container` runs a script or loads a resource. */
function expectInert(container: Element) {
  expect(
    container.querySelectorAll("script, img, iframe, object, embed, video, audio, source, link"),
  ).toHaveLength(0);
  for (const element of container.querySelectorAll("*")) {
    for (const { name, value } of element.attributes) {
      expect(name).not.toMatch(/^on|^src|^style$/);
      if (name === "href" || name === "action")
        expect(value).not.toMatch(/^\s*(javascript|data):/i);
    }
  }
  for (const link of within(container as HTMLElement).queryAllByText("bad link")) {
    fireEvent.click(link);
  }
  expect((window as { hacked?: boolean }).hacked).toBeUndefined();
}

describe("hostile Markdown", () => {
  it("S19: raw HTML, a javascript: link and an external image run and load nothing on the entry page", async () => {
    await create({ rule: hostile, rationale: hostile, alternatives: hostile, body: hostile });

    await show(screens.entry());

    const article = screen.getByRole("article");
    expectInert(article);
    expect(within(article).getAllByRole("link", { name: "external" })).toHaveLength(4);
  });

  it("S19: they run and load nothing in the preview of the form", async () => {
    await show(screens.creation());
    for (const label of ["Rule", "Rationale", "Alternatives", "Body"]) {
      type(label, hostile);
      const tabs = within(screen.getByRole("tablist", { name: `${label} editor` }));
      await userEvent.click(tabs.getByRole("tab", { name: "Preview" }));
    }
    // The previews only: React gives the form itself a `javascript:` action of its own.
    const previews = screen.getAllByRole("tabpanel", { name: "Preview" });
    expect(previews).toHaveLength(4);
    for (const preview of previews) {
      expect(within(preview).getByRole("link", { name: "external" })).toBeInTheDocument();
      expectInert(preview);
    }
  });
});

/** Records the clicks on a link that reach the page, and keeps jsdom from navigating. */
function followedLinks() {
  const followed: string[] = [];
  const listener = (event: Event) => {
    const link = (event.target as Element).closest("a");
    if (!link) return;
    event.preventDefault();
    followed.push(link.getAttribute("href") ?? "");
  };
  document.addEventListener("click", listener);
  onTestFinished(() => document.removeEventListener("click", listener));
  return followed;
}

const prompts = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("unsaved input", () => {
  it.each(["creation", "edit"] as const)(
    "S20: leaving the filled %s form by a link asks for confirmation",
    async (name) => {
      await create();
      const followed = followedLinks();
      await show(screens[name]());
      expect(prompts()).toBe(false);
      await userEvent.type(field("Rule"), " unsaved");
      expect(prompts()).toBe(true);
      const dialog = () => screen.getByRole("dialog", { name: "Leave without saving?" });
      const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
      const links = [
        ...nav.getAllByRole("link"),
        screen.getByRole("link", { name: "Knowledge base" }),
      ];

      for (const link of links) {
        await userEvent.click(link);
        expect(dialog()).toBeInTheDocument();
        await press("Stay");
      }
      expect(followed).toEqual([]);
      expect((field("Rule") as HTMLTextAreaElement).value).toContain("unsaved");

      await userEvent.click(nav.getByRole("link", { name: "Home" }));
      await userEvent.click(within(dialog()).getByRole("button", { name: "Leave" }));
      expect(followed).toEqual(["/"]);
    },
  );
});
