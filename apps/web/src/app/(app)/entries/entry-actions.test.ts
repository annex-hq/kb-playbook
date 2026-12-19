import type { MemberPrincipal } from "@annex-hq/auth";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { createEntryActions } from "./entry-actions";
import { newEntryForm } from "./form-state";

const { knowledge, newMember, reset, close } = await createTestKnowledge();
afterAll(close);

let ada: MemberPrincipal;
beforeEach(async () => {
  await reset();
  ada = await newMember("Ada");
});

const actions = createEntryActions({ knowledge, principal: async () => ada });

const typed = {
  ...newEntryForm.values,
  title: "Env vars",
  summary: "When reading a variable",
  appliesWhen: "A variable is read",
  rule: "Validate it once",
  rationale: "One place fails",
};

/** The form data of those values: a switch that is off submits nothing. */
function form(values: Partial<typeof typed> = {}) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ ...typed, ...values })) {
    if (value !== false) data.set(name, value === true ? "on" : value);
  }
  return data;
}

describe("create", () => {
  test("redirects to the created entry with the flag, and stores what was chosen", async () => {
    const outcome = await actions.create(
      form({ tags: "Next, env-vars,,", status: "active", private: false, body: "a\r\nb" }),
    );
    expect(outcome).toEqual({ redirect: "/entries/env-vars?created=1" });
    expect(await knowledge.getEntry(ada, "env-vars")).toMatchObject({
      tags: ["next", "env-vars"],
      status: "active",
      private: false,
      body: "a\nb",
    });
  });

  test("reports every invalid field and keeps the typed values", async () => {
    const values = {
      title: "?",
      summary: "a".repeat(301),
      appliesWhen: " ",
      rule: "",
      tags: "ok, not ok",
      private: false,
    };
    expect(await actions.create(form(values))).toEqual({
      errors: {
        slug: "Enter a slug",
        summary: "Use at most 300 characters",
        appliesWhen: "Enter when the rule applies",
        rule: "Enter the rule",
        tags: "Each tag takes lowercase letters, digits and single hyphens, 40 characters at most",
      },
      values: { ...typed, ...values },
    });
    expect(await knowledge.listEntries(ada)).toMatchObject({ items: [], total: 0 });
  });

  test("words a malformed slug, too many tags and a taken slug", async () => {
    const tags = Array.from({ length: 11 }, (_, index) => `t${index}`).join(",");
    expect(await actions.create(form({ slug: "Bad slug", tags }))).toMatchObject({
      errors: {
        slug: "Use lowercase letters, digits and single hyphens, with no hyphen at either end",
        tags: "Use at most 10 tags",
      },
    });

    await actions.create(form());
    expect(await actions.create(form())).toEqual({
      errors: { slug: "This slug is already used" },
      values: typed,
    });
  });
});

describe("update", () => {
  /** The form data of an edit of the stored entry. */
  async function edit(values: Partial<typeof typed> = {}) {
    const data = form(values);
    data.set(
      "expectedUpdatedAt",
      (await knowledge.getEntry(ada, "env-vars")).updatedAt.toISOString(),
    );
    return data;
  }
  beforeEach(async () => {
    await actions.create(form({ private: false }));
  });

  test("redirects to the entry with the flag, with or without a change", async () => {
    const saved = { redirect: "/entries/env-vars?saved=1" };
    expect(await actions.update("env-vars", await edit({ private: false }))).toEqual(saved);
    expect(await actions.update("env-vars", await edit({ private: false, rule: "New" }))).toEqual(
      saved,
    );
    expect(await knowledge.getEntry(ada, "env-vars")).toMatchObject({ rule: "New" });
  });

  test("keeps the typed values on invalid fields", async () => {
    const values = { rule: "", private: false };
    expect(await actions.update("env-vars", await edit(values))).toEqual({
      errors: { rule: "Enter the rule" },
      values: { ...typed, ...values },
    });
  });

  test("keeps the typed values on a stale form", async () => {
    const stale = await edit({ rule: "Mine", private: false });
    await actions.update("env-vars", await edit({ rule: "Theirs", private: false }));
    expect(await actions.update("env-vars", stale)).toEqual({
      errors: {},
      values: { ...typed, rule: "Mine", private: false },
      refusal: "changed",
    });
  });

  test("keeps the typed values when the entry is deleted", async () => {
    const data = await edit({ rule: "Mine" });
    await knowledge.deleteEntry(ada, "env-vars");
    expect(await actions.update("env-vars", data)).toEqual({
      errors: {},
      values: { ...typed, rule: "Mine" },
      refusal: "not_found",
    });
  });

  test("keeps the typed values when a non-author makes the entry private", async () => {
    const bob = await newMember("Bob");
    const asBob = createEntryActions({ knowledge, principal: async () => bob });
    expect(await asBob.update("env-vars", await edit({ rule: "Mine" }))).toEqual({
      errors: {},
      values: { ...typed, rule: "Mine" },
      refusal: "private_forbidden",
    });
  });
});

describe.each(["verify", "remove"] as const)("%s", (action) => {
  beforeEach(async () => {
    await actions.create(form());
  });

  test("redirects with the toast flag", async () => {
    expect(await actions[action]("env-vars")).toEqual({
      redirect: action === "verify" ? "/entries/env-vars?verified=1" : "/?deleted=1",
    });
    expect((await knowledge.listEntries(ada)).items).toHaveLength(action === "verify" ? 1 : 0);
  });

  test("redirects to the not found entry page when the entry vanished", async () => {
    await knowledge.deleteEntry(ada, "env-vars");
    expect(await actions[action]("env-vars")).toEqual({ redirect: "/entries/env-vars" });
  });
});

describe("history", () => {
  test("gives the lines after the cursor, and null once the entry is not found", async () => {
    await actions.create(form());
    await actions.verify("env-vars");
    const { lines } = await knowledge.getEntryHistory(ada, "env-vars");

    expect(await actions.history("env-vars", lines[0]?.id as number)).toEqual({
      lines: [lines[1]],
      hasMore: false,
    });
    await knowledge.deleteEntry(ada, "env-vars");
    expect(await actions.history("env-vars", lines[0]?.id as number)).toBeNull();
  });
});
