// The scenarios of the Entries feature on the knowledge services.
import {
  AuthenticationError,
  anonymous,
  ForbiddenError,
  type MemberPrincipal,
  NotFoundError,
  type Principal,
} from "@annex-hq/auth";
import { entries, entryHistory } from "@annex-hq/database";
import { asc } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { ConflictError, EntryValidationError } from "./errors.ts";
import type { EntryInput, UpdateEntryInput } from "./input.ts";
import { createTestKnowledge } from "./testing.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const start = new Date("2026-03-04T05:06:07.089Z");
let now = start;
const { knowledge, db, newMember, rename, deactivate, reset, close } = await createTestKnowledge({
  clock: () => now,
});
afterAll(close);

let ada: MemberPrincipal;
let bob: MemberPrincipal;
beforeEach(async () => {
  now = start;
  await reset();
  ada = await newMember("Ada");
  bob = await newMember("Bob");
});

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

/** The whole entry as last read by `principal`, as an edit form sends it back, with `values`. */
async function edit(
  values: Partial<UpdateEntryInput> = {},
  principal: Principal = ada,
  slug = SLUG,
): Promise<UpdateEntryInput> {
  const entry = await knowledge.getEntry(principal, slug);
  return {
    title: entry.title,
    summary: entry.summary,
    tags: entry.tags,
    appliesWhen: entry.appliesWhen,
    notAppliesWhen: entry.notAppliesWhen,
    rule: entry.rule,
    rationale: entry.rationale,
    alternatives: entry.alternatives,
    body: entry.body,
    private: entry.private,
    status: entry.status,
    expectedUpdatedAt: entry.updatedAt,
    ...values,
  };
}

const stored = () => db.select().from(entries).orderBy(asc(entries.slug));
const lines = () => db.select().from(entryHistory).orderBy(asc(entryHistory.id));
const snapshot = async () => ({ entries: await stored(), history: await lines() });

const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  );

/** Every read and write of an entry, on the entry of `SLUG`. */
const reads = (principal: Principal) => ({
  get: () => knowledge.getEntry(principal, SLUG),
  getForEdit: () => knowledge.getEntryForEdit(principal, SLUG),
  list: () => knowledge.listEntries(principal),
  history: () => knowledge.getEntryHistory(principal, SLUG),
});
const writes = (principal: Principal, input: UpdateEntryInput) => ({
  create: () => create({ slug: "another" }, principal),
  update: () => knowledge.updateEntry(principal, SLUG, input),
  verify: () => knowledge.verifyEntry(principal, SLUG),
  delete: () => knowledge.deleteEntry(principal, SLUG),
});

describe("entries", () => {
  test("S1: a creation with the required fields only is a private draft verified today, with one create line", async () => {
    expect(await create()).toEqual({ slug: SLUG });

    expect(await knowledge.getEntry(ada, SLUG)).toMatchObject({
      ...required,
      private: true,
      status: "draft",
      tags: [],
      notAppliesWhen: null,
      alternatives: null,
      body: null,
      authorId: ada.member.userId,
      verifiedAt: start,
      notVerifiedDays: null,
    });
    expect(await lines()).toMatchObject([
      { userId: ada.member.userId, action: "create", fields: [], createdAt: start },
    ]);
  });

  test("S2: an empty slug is derived from the title", async () => {
    expect(await create({ slug: "", title: "Gérer les variables d'env" })).toEqual({
      slug: "gerer-les-variables-d-env",
    });
  });

  test("S3: a title that gives no slug is refused on the slug, and nothing is written", async () => {
    const error = await refusal(create({ slug: "", title: "?! …" }));
    expect(error).toBeInstanceOf(EntryValidationError);
    expect((error as EntryValidationError).problems).toEqual({ slug: "required" });
    expect(await snapshot()).toEqual({ entries: [], history: [] });
  });

  test("S4: the slug of another member's private entry is refused as any taken slug", async () => {
    await create({ slug: "hidden" });
    await create({ slug: "shared", private: false });
    const before = await snapshot();

    const hidden = await refusal(create({ slug: "hidden" }, bob));
    const shared = await refusal(create({ slug: "shared" }, bob));

    expect(hidden).toBeInstanceOf(ConflictError);
    expect(hidden).toMatchObject({ code: "slug_taken", message: "This slug is already used" });
    expect(shared).toMatchObject({ code: "slug_taken", message: "This slug is already used" });
    expect(await snapshot()).toEqual(before);
  });

  test("S4: two simultaneous creations with one slug give one entry", async () => {
    const results = await Promise.allSettled([create(), create({}, bob)]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({
      reason: { code: "slug_taken" },
    });
    expect(await stored()).toHaveLength(1);
    expect(await lines()).toHaveLength(1);
  });

  const limits = [
    ["slug", 120],
    ["title", 200],
    ["summary", 300],
    ["appliesWhen", 500],
    ["notAppliesWhen", 500],
    ["rule", 5_000],
    ["rationale", 5_000],
    ["alternatives", 5_000],
    ["body", 20_000],
  ] as const;

  test.each(limits)("S5: %s is accepted at %i characters", async (field, limit) => {
    const value = "a".repeat(limit);
    const { slug } = await create({ slug: "limit", [field]: value });
    expect((await knowledge.getEntry(ada, slug))[field]).toBe(value);
  });

  test.each(limits)(
    "S5: %s over %i characters is refused and writes nothing",
    async (field, limit) => {
      const value = "a".repeat(limit + 1);
      const error = await refusal(create({ slug: "limit", [field]: value }));
      expect((error as EntryValidationError).problems).toEqual({ [field]: "too_long" });
      expect(await snapshot()).toEqual({ entries: [], history: [] });

      // The same limit holds on an edit; the slug is not editable.
      if (field === "slug") return;
      await create();
      const before = await snapshot();
      const onEdit = await refusal(
        knowledge.updateEntry(ada, SLUG, await edit({ [field]: value })),
      );
      expect((onEdit as EntryValidationError).problems).toEqual({ [field]: "too_long" });
      expect(await snapshot()).toEqual(before);
    },
  );

  const tags = (count: number) => Array.from({ length: count }, (_, index) => `t${index}`);

  test("S5: 10 tags and a tag of 40 characters are accepted", async () => {
    await create({ tags: tags(10) });
    expect((await knowledge.getEntry(ada, SLUG)).tags).toEqual(tags(10));
    await create({ slug: "long-tag", tags: ["a".repeat(40)] });
    expect((await knowledge.getEntry(ada, "long-tag")).tags).toEqual(["a".repeat(40)]);
  });

  test.each([
    ["an 11th tag", tags(11), "too_many"],
    ["a tag of 41 characters", ["a".repeat(41)], "invalid"],
    ["a tag with a space", ["two words"], "invalid"],
    ["a tag with a double hyphen", ["a--b"], "invalid"],
    ["a tag ending in a hyphen", ["a-"], "invalid"],
  ])("S5: %s is refused and writes nothing", async (_case, value, problem) => {
    const error = await refusal(create({ tags: value }));
    expect((error as EntryValidationError).problems).toEqual({ tags: problem });
    expect(await snapshot()).toEqual({ entries: [], history: [] });
  });

  test.each([
    ["another member", "member"],
    ["an admin", "admin"],
  ] as const)("S6: the private entry of another is not found for %s", async (_case, profile) => {
    await create();
    const input = await edit({ rule: "Mine" });
    const other = await newMember("Eve", profile);
    const before = await snapshot();
    const { list, ...byUrl } = reads(other);
    const { create: _, ...onEntry } = writes(other, input);

    for (const [name, call] of Object.entries({ ...byUrl, ...onEntry })) {
      const error = await refusal(call());
      expect(error, name).toBeInstanceOf(NotFoundError);
      expect((error as Error).message, name).toBe("Entry not found");
    }
    expect(await list()).toMatchObject({ items: [], total: 0 });
    expect(await snapshot()).toEqual(before);
  });

  test("S7: an edit of the shared entry of someone else keeps the author and names the changed fields", async () => {
    await create({ private: false });

    await knowledge.updateEntry(bob, SLUG, await edit({ rule: "New", tags: ["env"] }, bob));

    expect(await knowledge.getEntry(ada, SLUG)).toMatchObject({
      rule: "New",
      tags: ["env"],
      authorId: ada.member.userId,
      authorName: "Ada",
    });
    const written = await lines();
    expect(written).toHaveLength(2);
    expect(written[1]).toMatchObject({ userId: bob.member.userId, action: "update" });
    expect([...(written[1]?.fields ?? [])].sort()).toEqual(["rule", "tags"]);
  });

  test("S8: a non-author cannot make a shared entry private, even after editing it; the author can", async () => {
    await create({ private: false });
    await knowledge.updateEntry(bob, SLUG, await edit({ rule: "Bob's" }, bob));
    const before = await snapshot();

    const error = await refusal(
      knowledge.updateEntry(bob, SLUG, await edit({ private: true }, bob)),
    );
    expect(error).toBeInstanceOf(ForbiddenError);
    expect(await snapshot()).toEqual(before);

    await knowledge.updateEntry(ada, SLUG, await edit({ private: true }));
    expect((await knowledge.getEntry(ada, SLUG)).private).toBe(true);
  });

  test("S9: a second save from a stale form is refused and writes nothing", async () => {
    await create();
    const stale = await edit();
    await knowledge.updateEntry(ada, SLUG, { ...stale, rule: "First" });
    const before = await snapshot();

    const error = await refusal(knowledge.updateEntry(ada, SLUG, { ...stale, rule: "Second" }));

    expect(error).toMatchObject({ code: "entry_changed" });
    expect(await snapshot()).toEqual(before);
  });

  test("S10: a save without change writes nothing", async () => {
    await create({ tags: ["env"], body: "Text" });
    const before = await snapshot();
    now = new Date(start.getTime() + DAY_MS);

    await knowledge.updateEntry(ada, SLUG, await edit());

    expect(await snapshot()).toEqual(before);
  });

  test("S11: a save on an entry deleted or made private meanwhile is not found", async () => {
    await create({ private: false });
    const asBob = await edit({ rule: "Mine" }, bob);
    await knowledge.updateEntry(ada, SLUG, await edit({ private: true }));
    const hidden = await refusal(knowledge.updateEntry(bob, SLUG, asBob));
    expect(hidden).toBeInstanceOf(NotFoundError);

    const asAda = await edit({ rule: "Mine" });
    await knowledge.deleteEntry(ada, SLUG);
    const deleted = await refusal(knowledge.updateEntry(ada, SLUG, asAda));
    expect(deleted).toBeInstanceOf(NotFoundError);
    expect(await stored()).toEqual([]);
  });

  test("S12: marking as verified moves verifiedAt only and adds a history line, whatever was last read", async () => {
    await create({ private: false });
    // What bob read before the edit of ada.
    await knowledge.getEntry(bob, SLUG);
    now = new Date(start.getTime() + DAY_MS);
    await knowledge.updateEntry(ada, SLUG, await edit({ rule: "Newer" }));
    const [before] = await stored();
    now = new Date(start.getTime() + 2 * DAY_MS);

    await knowledge.verifyEntry(bob, SLUG);

    expect(await stored()).toEqual([{ ...before, verifiedAt: now }]);
    const written = await lines();
    expect(written).toHaveLength(3);
    expect(written[2]).toMatchObject({
      userId: bob.member.userId,
      action: "update",
      fields: ["verifiedAt"],
      createdAt: now,
    });
  });

  test("S13: an entry verified 180 days ago is verified, at 181 days it is not for 181 days", async () => {
    await create();

    now = new Date(start.getTime() + 180 * DAY_MS);
    expect((await knowledge.getEntry(ada, SLUG)).notVerifiedDays).toBeNull();

    now = new Date(start.getTime() + 181 * DAY_MS);
    expect((await knowledge.getEntry(ada, SLUG)).notVerifiedDays).toBe(181);
  });

  test("S14: a deleted entry is gone, its history lines stay, and a second deletion is not found", async () => {
    await create({ private: false });
    const [created] = await lines();

    await knowledge.deleteEntry(bob, SLUG);

    expect(await stored()).toEqual([]);
    const written = await lines();
    expect(written).toMatchObject([
      { action: "create" },
      { action: "delete", userId: bob.member.userId, entryId: created?.entryId, fields: [] },
    ]);
    const again = await refusal(knowledge.deleteEntry(bob, SLUG));
    expect(again).toBeInstanceOf(NotFoundError);
    expect((again as Error).message).toBe("Entry not found");
    expect(await lines()).toEqual(written);
  });

  test("S15: the history of 150 lines comes as 100 then 50", async () => {
    await create();
    for (let write = 1; write < 150; write += 1) await knowledge.verifyEntry(ada, SLUG);

    const first = await knowledge.getEntryHistory(ada, SLUG);
    expect(first.lines).toHaveLength(100);
    expect(first.hasMore).toBe(true);
    const second = await knowledge.getEntryHistory(ada, SLUG, first.lines.at(-1)?.id);
    expect(second.lines).toHaveLength(50);
    expect(second.hasMore).toBe(false);
    expect(new Set([...first.lines, ...second.lines].map((line) => line.id)).size).toBe(150);
  });

  test("S16: a renamed member appears under their new name in the history and as owner", async () => {
    await create({ private: false });

    await rename(ada.member.userId, "Ada Lovelace");

    expect((await knowledge.getEntry(bob, SLUG)).authorName).toBe("Ada Lovelace");
    expect((await knowledge.getEntryHistory(bob, SLUG)).lines).toMatchObject([
      { userName: "Ada Lovelace" },
    ]);
  });

  test.each(["an anonymous caller", "a deactivated member"])(
    "S17: %s is refused everything",
    async (caller) => {
      await create({ private: false });
      const input = await edit({ rule: "Mine" });
      let principal: Principal = anonymous;
      if (caller === "a deactivated member") {
        await deactivate(bob.member.userId);
        principal = bob;
      }
      const before = await snapshot();

      const calls = { ...reads(principal), ...writes(principal, input) };
      for (const [name, call] of Object.entries(calls)) {
        expect(await refusal(call()), name).toBeInstanceOf(AuthenticationError);
      }
      expect(await snapshot()).toEqual(before);
    },
  );

  test("S17: a read_only token reads and is refused every write", async () => {
    await create();
    const token: MemberPrincipal = { ...ada, credential: { kind: "token", scope: "read_only" } };
    const input = await edit({ rule: "Mine" });
    const before = await snapshot();

    expect(await reads(token).get()).toMatchObject({ slug: SLUG });
    expect(await reads(token).getForEdit()).toMatchObject({ slug: SLUG });
    expect(await reads(token).list()).toMatchObject({
      items: [{ slug: SLUG }],
      total: 1,
      limit: 100,
      offset: 0,
    });
    expect((await reads(token).history()).lines).toHaveLength(1);
    for (const [name, call] of Object.entries(writes(token, input))) {
      expect(await refusal(call()), name).toBeInstanceOf(ForbiddenError);
    }
    expect(await snapshot()).toEqual(before);
  });

  test("S18: the list is empty, then holds the visible titles A to Z, never another's private one", async () => {
    expect(await knowledge.listEntries(ada)).toMatchObject({
      items: [],
      total: 0,
      limit: 100,
      offset: 0,
    });
    await create({ title: "Zebra" });
    expect(await knowledge.listEntries(bob)).toMatchObject({ items: [], total: 0 });
    await create({ title: "mango", private: false }, bob);
    await create({ title: "Éclair", private: false }, bob);
    await create({ title: "Apple" });
    await create({ title: "Banana" }, bob);

    expect((await knowledge.listEntries(ada)).items.map((entry) => entry.title)).toEqual([
      "Apple",
      "Éclair",
      "mango",
      "Zebra",
    ]);
  });
});
