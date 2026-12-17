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
    expect(await knowledge.listEntries(ada)).toEqual([]);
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
