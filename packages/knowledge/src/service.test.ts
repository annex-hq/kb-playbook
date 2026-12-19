import {
  AuthenticationError,
  anonymous,
  ForbiddenError,
  type MemberPrincipal,
  NotFoundError,
  type Principal,
  ValidationError,
} from "@annex-hq/auth";
import { entries, entryHistory } from "@annex-hq/database";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { ConflictError, EntryValidationError } from "./errors.ts";
import type { EntryInput, UpdateEntryInput } from "./input.ts";
import type { ListEntriesOptions } from "./list-options.ts";
import { toConsultGetItem } from "./service.ts";
import { createTestKnowledge } from "./testing.ts";

const now = new Date("2026-03-04T05:06:07.089Z");
const { knowledge, db, newMember, rename, deactivate, reset, close } = await createTestKnowledge({
  clock: () => now,
});
afterAll(close);

let ada: MemberPrincipal;
beforeEach(async () => {
  await reset();
  ada = await newMember("Ada");
});

const required = {
  title: "Environment variables",
  summary: "When reading a variable",
  appliesWhen: "A variable is read",
  rule: "Validate it once",
  rationale: "One place fails",
};
const input = (values: Partial<EntryInput> = {}): EntryInput => ({ ...required, ...values });
const create = (values: Partial<EntryInput> = {}, principal: Principal = ada) =>
  knowledge.createEntry(principal, input(values));
const stored = () => db.select().from(entries);
const history = () => db.select().from(entryHistory);
const emptyPage = { items: [], total: 0, limit: 100, offset: 0 };

async function problems(values: Partial<EntryInput>) {
  const error = await create(values).then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (error === undefined) return {};
  if (!(error instanceof EntryValidationError)) throw error;
  expect(error.fields).toEqual(Object.keys(error.problems));
  return error.problems;
}

const readOnly = (member: MemberPrincipal): MemberPrincipal => ({
  ...member,
  credential: { kind: "token", scope: "read_only" },
});

describe("creation", () => {
  test("with the required fields only gives a private draft verified today, and one history line", async () => {
    expect(await create()).toEqual({ slug: "environment-variables" });

    const entry = await knowledge.getEntry(ada, "environment-variables");
    expect(entry).toMatchObject({
      ...required,
      authorId: ada.member.userId,
      authorName: "Ada",
      private: true,
      status: "draft",
      tags: [],
      notAppliesWhen: null,
      alternatives: null,
      body: null,
      verifiedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    expect(await history()).toEqual([
      {
        id: 1,
        entryId: entry.id,
        userId: ada.member.userId,
        action: "create",
        fields: [],
        createdAt: now,
      },
    ]);
  });

  test("keeps the privacy and status chosen, and the author's current name", async () => {
    await create({ private: false, status: "deprecated" });
    await rename(ada.member.userId, "Countess");
    expect(await knowledge.getEntry(ada, "environment-variables")).toMatchObject({
      private: false,
      status: "deprecated",
      authorId: ada.member.userId,
      authorName: "Countess",
    });
    expect(await problems({ slug: "other", status: "published" })).toEqual({ status: "invalid" });
  });

  test("the database rejects a bad status and a malformed slug", async () => {
    const row = {
      ...required,
      slug: "fine",
      authorId: ada.member.userId,
      private: true,
      status: "draft" as const,
      tags: [],
      verifiedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const rejects = (values: object, constraint: string) =>
      expect(db.insert(entries).values({ ...row, ...values })).rejects.toMatchObject({
        cause: { constraint },
      });
    await rejects({ status: "published" }, "entries_status_check");
    for (const slug of ["Upper", "-edge", "edge-", "two--hyphens", "with space", ""]) {
      await rejects({ slug }, "entries_slug_check");
    }
    expect(await stored()).toEqual([]);
  });
});

describe("slug", () => {
  test.each([
    ["Gérer les variables d'env", "gerer-les-variables-d-env"],
    ["Đồng Œuvre Æther Straße ẞ", "dong-oeuvre-aether-strasse-ss"],
    ["  --Next.js 16 & pnpm!  ", "next-js-16-pnpm"],
    [`${"a".repeat(119)} bcd`, "a".repeat(119)],
  ])("is derived from the title %s", async (title, slug) => {
    expect(await create({ title, slug: "  " })).toEqual({ slug });
  });

  test("cannot be derived from a title that holds nothing to keep", async () => {
    expect(await problems({ title: "¿ 日本 ?" })).toEqual({ slug: "required" });
    expect(await stored()).toEqual([]);
  });

  test.each(["Upper", "-edge", "edge-", "two--hyphens", "with space", "é"])(
    "refuses the given slug %s",
    async (slug) => {
      expect(await problems({ slug })).toEqual({ slug: "invalid" });
      expect(await stored()).toEqual([]);
    },
  );

  test("is refused when taken, also by another member's private entry", async () => {
    await create({ slug: "taken" });
    const bob = await newMember("Bob");
    const refused = create({ slug: "taken" }, bob);
    await expect(refused).rejects.toBeInstanceOf(ConflictError);
    await expect(create({ slug: "taken" }, bob)).rejects.toMatchObject({
      code: "slug_taken",
      message: "This slug is already used",
    });
    expect(await history()).toHaveLength(1);
  });

  test("gives one entry and one history line to two simultaneous creations", async () => {
    const bob = await newMember("Bob");
    const results = await Promise.allSettled([create(), create({}, bob)]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((result) => result.status === "rejected")?.reason).toBeInstanceOf(
      ConflictError,
    );
    expect(await stored()).toHaveLength(1);
    expect(await history()).toHaveLength(1);
  });
});

describe("fields", () => {
  test.each([
    ["slug", 120],
    ["title", 200],
    ["summary", 300],
    ["appliesWhen", 500],
    ["notAppliesWhen", 500],
    ["rule", 5_000],
    ["rationale", 5_000],
    ["alternatives", 5_000],
    ["body", 20_000],
  ] as const)("accepts %s at %i characters and refuses one more", async (field, limit) => {
    expect(await problems({ [field]: "a".repeat(limit + 1) })).toEqual({ [field]: "too_long" });
    expect(await stored()).toEqual([]);
    expect(await history()).toEqual([]);
    expect(await problems({ [field]: "a".repeat(limit) })).toEqual({});
  });

  test("counts an emoji and a CRLF line break as one character each", async () => {
    const summary = `${"😀".repeat(150)}\r\n${"a".repeat(149)}`;
    expect(await problems({ summary })).toEqual({});
    expect(await problems({ slug: "other", summary: `${summary}a` })).toEqual({
      summary: "too_long",
    });
  });

  test("are stored trimmed when required, null when blank and optional, with LF line breaks", async () => {
    await create({
      title: "  Title  ",
      slug: " title ",
      rule: "\r\n one\r\ntwo \r\n",
      notAppliesWhen: "",
      alternatives: " \r\n ",
      body: "    code\r\nmore\r",
    });
    expect(await knowledge.getEntry(ada, "title")).toMatchObject({
      title: "Title",
      rule: "one\ntwo",
      notAppliesWhen: null,
      alternatives: null,
      body: "    code\nmore\n",
    });
  });

  test("are all named at once when invalid, and nothing is written", async () => {
    expect(
      await problems({
        title: " ",
        summary: "",
        appliesWhen: "\n",
        rule: " ",
        rationale: "",
        tags: ["a b"],
        status: "other",
      }),
    ).toEqual({
      title: "required",
      slug: "required",
      summary: "required",
      appliesWhen: "required",
      rule: "required",
      rationale: "required",
      tags: "invalid",
      status: "invalid",
    });
    expect(await stored()).toEqual([]);
    expect(await history()).toEqual([]);
  });

  test("tags are lowercased, trimmed, deduplicated, and empty ones ignored", async () => {
    await create({ tags: [" Next ", "", "  ", "next", "env-vars", "a".repeat(40)] });
    expect((await knowledge.getEntry(ada, "environment-variables")).tags).toEqual([
      "next",
      "env-vars",
      "a".repeat(40),
    ]);
  });

  test("accept 10 tags and refuse an 11th or a malformed one", async () => {
    const ten = Array.from({ length: 10 }, (_, index) => `t${index}`);
    expect(await problems({ tags: [...ten, "t10"] })).toEqual({ tags: "too_many" });
    for (const bad of ["a b", "-a", "a--b", "é", "a".repeat(41)]) {
      expect(await problems({ tags: [bad] })).toEqual({ tags: "invalid" });
    }
    expect(await stored()).toEqual([]);
    expect(await problems({ tags: [...ten, "T0"] })).toEqual({});
  });
});

describe("listEntries activeOnly", () => {
  const slugs = async (principal: Principal, activeOnly = true) =>
    (await knowledge.listEntries(principal, { activeOnly })).items.map((entry) => entry.slug);

  test("returns only visible active entries, including the author's private (S1)", async () => {
    await create({ slug: "draft", title: "Draft" });
    await create({ slug: "deprecated", title: "Old", status: "deprecated" });
    await create({ slug: "secret", title: "Secret", status: "active" });
    await create({ slug: "shared", title: "Shared", status: "active", private: false });
    const bob = await newMember("Bob");
    await create({ slug: "bobs-secret", title: "Bob secret", status: "active" }, bob);

    for (const principal of [ada, readOnly(ada)]) {
      const page = await knowledge.listEntries(principal, { activeOnly: true });
      expect(page.items.map((entry) => entry.slug)).toEqual(["secret", "shared"]);
      for (const item of page.items) expect(item.status).toBe("active");
    }
    const admin = await newMember("Root", "admin");
    const impersonating: Principal = { ...ada, impersonatorId: admin.member.userId };
    expect(await slugs(bob)).toEqual(["bobs-secret", "shared"]);
    expect(await slugs(admin)).toEqual(["shared"]);
    expect(await slugs(impersonating)).toEqual(["secret", "shared"]);
  });

  test("with activeOnly, q, tag and notVerified combine with AND (S5)", async () => {
    const setEntry = (slug: string, values: Partial<typeof entries.$inferInsert>) =>
      db.update(entries).set(values).where(eq(entries.slug, slug));
    const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    await create({
      slug: "hit",
      title: "Hit",
      summary: "postgres",
      status: "active",
      tags: ["env-vars"],
      private: false,
    });
    await create({
      slug: "draft-hit",
      title: "Draft hit",
      summary: "postgres",
      tags: ["env-vars"],
    });
    await create({
      slug: "miss",
      title: "Miss",
      summary: "plain",
      status: "active",
      private: false,
    });
    await setEntry("hit", { verifiedAt: daysAgo(200) });
    await setEntry("miss", { verifiedAt: daysAgo(200) });

    const slugs = (
      await knowledge.listEntries(ada, {
        activeOnly: true,
        query: "postgres",
        tag: "env-vars",
        notVerifiedSinceDays: 180,
      })
    ).items.map((entry) => entry.slug);
    expect(slugs).toEqual(["hit"]);
  });

  test("without activeOnly still returns every visible status", async () => {
    await create({ slug: "draft", title: "Draft" });
    await create({ slug: "active", title: "Active", status: "active" });
    expect((await knowledge.listEntries(ada)).items.map((entry) => entry.slug)).toEqual([
      "active",
      "draft",
    ]);
  });
});

describe("getEntry activeOnly", () => {
  beforeEach(async () => {
    await create({ slug: "draft", title: "Draft" });
    await create({ slug: "deprecated", title: "Old", status: "deprecated" });
    await create({ slug: "secret", title: "Secret", status: "active" });
    await create({
      slug: "shared",
      title: "Shared",
      status: "active",
      private: false,
      appliesWhen: "always",
      rule: "Do it",
      rationale: "Because",
    });
  });

  test("returns full consult get fields with category null (S2)", async () => {
    const entry = await knowledge.getEntry(ada, "shared", { activeOnly: true });
    expect(toConsultGetItem(entry)).toMatchObject({
      slug: "shared",
      title: "Shared",
      summary: "When reading a variable",
      category: null,
      status: "active",
      appliesWhen: "always",
      rule: "Do it",
      rationale: "Because",
    });
    const shaped = toConsultGetItem(entry);
    expect(shaped).not.toHaveProperty("authorName");
    expect(shaped).not.toHaveProperty("notVerifiedDays");
    expect(shaped).not.toHaveProperty("authorId");
  });

  test("own draft and deprecated answer like missing (S3)", async () => {
    const missing = await knowledge.getEntry(ada, "nothing").catch((error: unknown) => error);
    expect(missing).toBeInstanceOf(NotFoundError);
    for (const slug of ["draft", "deprecated"]) {
      await expect(knowledge.getEntry(ada, slug, { activeOnly: true })).rejects.toEqual(missing);
    }
    expect((await knowledge.getEntry(ada, "draft")).title).toBe("Draft");
  });

  test("another member's private active answers like missing (S4)", async () => {
    const bob = await newMember("Bob");
    const admin = await newMember("Root", "admin");
    const impersonating: Principal = { ...bob, impersonatorId: admin.member.userId };
    const missing = await knowledge.getEntry(bob, "nothing").catch((error: unknown) => error);
    for (const principal of [bob, readOnly(bob), admin, impersonating]) {
      await expect(knowledge.getEntry(principal, "secret", { activeOnly: true })).rejects.toEqual(
        missing,
      );
    }
  });

  test("author's private active is visible (S1 get)", async () => {
    for (const principal of [ada, readOnly(ada)]) {
      expect((await knowledge.getEntry(principal, "secret", { activeOnly: true })).title).toBe(
        "Secret",
      );
    }
  });

  test("read_only and impersonating admin match member visibility (S9, S10)", async () => {
    const admin = await newMember("Root", "admin");
    const impersonating: Principal = { ...ada, impersonatorId: admin.member.userId };
    for (const principal of [readOnly(ada), impersonating]) {
      expect((await knowledge.getEntry(principal, "secret", { activeOnly: true })).slug).toBe(
        "secret",
      );
    }
  });
});

describe("rights", () => {
  const slugs = async (principal: Principal) =>
    (await knowledge.listEntries(principal)).items.map((entry) => entry.slug);

  beforeEach(async () => {
    await create({ slug: "secret", title: "Secret" });
    await create({ slug: "shared", title: "Shared", private: false });
  });

  test("the author and their read_only token see their private entry", async () => {
    for (const principal of [ada, readOnly(ada)]) {
      expect(await slugs(principal)).toEqual(["secret", "shared"]);
      expect((await knowledge.getEntry(principal, "secret")).title).toBe("Secret");
    }
  });

  test("another member, an admin and an impersonating admin get the missing-entry answer", async () => {
    const bob = await newMember("Bob");
    const admin = await newMember("Root", "admin");
    const impersonating: Principal = { ...bob, impersonatorId: admin.member.userId };
    const missing = await knowledge.getEntry(bob, "nothing").catch((error: unknown) => error);
    expect(missing).toBeInstanceOf(NotFoundError);
    for (const principal of [bob, readOnly(bob), admin, impersonating]) {
      expect(await slugs(principal)).toEqual(["shared"]);
      await expect(knowledge.getEntry(principal, "secret")).rejects.toEqual(missing);
      expect((await knowledge.getEntry(principal, "shared")).authorName).toBe("Ada");
    }
  });

  test("an admin impersonating the author has the author's rights", async () => {
    const admin = await newMember("Root", "admin");
    const impersonating: Principal = { ...ada, impersonatorId: admin.member.userId };
    expect(await slugs(impersonating)).toEqual(["secret", "shared"]);
  });

  test.each(["anonymous", "deactivated"])("%s callers read and write nothing", async (kind) => {
    let principal: Principal = anonymous;
    if (kind === "deactivated") {
      principal = await newMember("Gone");
      await deactivate(principal.member.userId);
    }
    await expect(create({ slug: "new" }, principal)).rejects.toBeInstanceOf(AuthenticationError);
    await expect(knowledge.getEntry(principal, "shared")).rejects.toBeInstanceOf(
      AuthenticationError,
    );
    await expect(knowledge.listEntries(principal)).rejects.toBeInstanceOf(AuthenticationError);
    expect(await stored()).toHaveLength(2);
    expect(await history()).toHaveLength(2);
  });

  test("a read_only token cannot create", async () => {
    await expect(create({ slug: "new" }, readOnly(ada))).rejects.toBeInstanceOf(ForbiddenError);
    expect(await stored()).toHaveLength(2);
    expect(await history()).toHaveLength(2);
  });

  test("a deactivated author's private entries are hidden, their others stay under their name", async () => {
    const admin = await newMember("Root", "admin");
    await deactivate(ada.member.userId);
    expect(await slugs(admin)).toEqual(["shared"]);
    await expect(knowledge.getEntry(admin, "secret")).rejects.toBeInstanceOf(NotFoundError);
    expect((await knowledge.getEntry(admin, "shared")).authorName).toBe("Ada");
  });
});

describe("listEntries", () => {
  test("defaults to limit 100, offset 0 and an empty page", async () => {
    await expect(knowledge.listEntries(ada)).resolves.toEqual(emptyPage);
    await expect(knowledge.listEntries(ada, {})).resolves.toEqual(emptyPage);
  });

  test("each item exposes the R5 fields only", async () => {
    await create({ slug: "listed", title: "Listed", tags: ["env-vars"], private: false });
    expect((await knowledge.listEntries(ada)).items).toEqual([
      {
        slug: "listed",
        title: "Listed",
        summary: required.summary,
        tags: ["env-vars"],
        status: "draft",
        private: false,
        updatedAt: now,
        verifiedAt: now,
        authorName: "Ada",
      },
    ]);
  });

  test("sorts by title A to Z with case and accents, then slug when titles match", async () => {
    for (const title of ["zeta", "Éclair", "Beta", "alpha"]) await create({ title });
    await create({ slug: "dup-b", title: "dup" });
    await create({ slug: "dup-a", title: "dup" });
    expect((await knowledge.listEntries(ada)).items.map((entry) => entry.title)).toEqual([
      "alpha",
      "Beta",
      "dup",
      "dup",
      "Éclair",
      "zeta",
    ]);
    const dups = (await knowledge.listEntries(ada)).items.filter((entry) => entry.title === "dup");
    expect(dups.map((entry) => entry.slug)).toEqual(["dup-a", "dup-b"]);
  });

  test("returns 100 items and total 150, then the next 50 from offset 100", async () => {
    for (let index = 0; index < 150; index += 1) {
      await create({ slug: `e-${String(index).padStart(3, "0")}`, title: `Entry ${index}` });
    }
    const all = (await knowledge.listEntries(ada, { limit: 200 })).items;
    expect(all).toHaveLength(150);
    const first = await knowledge.listEntries(ada);
    expect(first).toMatchObject({ total: 150, limit: 100, offset: 0 });
    expect(first.items).toEqual(all.slice(0, 100));
    const second = await knowledge.listEntries(ada, { offset: 100 });
    expect(second).toMatchObject({ total: 150, limit: 100, offset: 100 });
    expect(second.items).toEqual(all.slice(100));
  });

  test("lowers a limit above 200 to 200 items", async () => {
    for (let index = 0; index < 201; index += 1) {
      await create({ slug: `e-${index}`, title: `Entry ${index}` });
    }
    const page = await knowledge.listEntries(ada, { limit: 500 });
    expect(page).toMatchObject({ total: 201, limit: 200 });
    expect(page.items).toHaveLength(200);
  });

  test.each([
    { offset: -1 },
    { offset: 1.5 },
    { limit: 0 },
    { limit: -5 },
    { limit: 1.5 },
  ] as const)("refuses invalid pagination %#", async (options) => {
    await expect(knowledge.listEntries(ada, options)).rejects.toBeInstanceOf(ValidationError);
  });

  test("names every invalid field, as the API does", async () => {
    const options = { limit: 0, offset: -1, order: "up" } as unknown as ListEntriesOptions;
    await expect(knowledge.listEntries(ada, options)).rejects.toMatchObject({
      message: "Invalid fields: limit, offset, order",
      fields: ["limit", "offset", "order"],
    });
  });
});

describe("listEntries search, filters and sort", () => {
  const slugs = async (options: ListEntriesOptions, principal: Principal = ada) =>
    (await knowledge.listEntries(principal, options)).items.map((entry) => entry.slug);
  const setEntry = (slug: string, values: Partial<typeof entries.$inferInsert>) =>
    db.update(entries).set(values).where(eq(entries.slug, slug));
  const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  test("a query of two words lists only the entries holding both (S2)", async () => {
    await create({ slug: "one", title: "Deploy previews" });
    await create({ slug: "both", title: "Deploy previews", summary: "Neon branch per preview" });
    expect(await slugs({ query: "  deploy \t NEON  " })).toEqual(["both"]);
    expect(await slugs({ query: "deploy" })).toEqual(["both", "one"]);
    expect(await slugs({ query: "   " })).toEqual(["both", "one"]);
  });

  test("matches a substring, and % and _ only as text (S3)", async () => {
    await create({ slug: "env", title: "Environment variables" });
    await create({ slug: "percent", title: "Cover 100% of routes" });
    await create({ slug: "underscore", title: "Name it snake_case" });
    expect(await slugs({ query: "env" })).toEqual(["env"]);
    expect(await slugs({ query: "%" })).toEqual(["percent"]);
    expect(await slugs({ query: "e_c" })).toEqual(["underscore"]);
    expect(await slugs({ query: "0%" })).toEqual(["percent"]);
    expect(await slugs({ query: "\\" })).toEqual([]);
  });

  test("searches slug, applies-when, rule, body and tags; a body-only hit is an index item (S4)", async () => {
    await create({ slug: "in-body", title: "Pool", body: "Use the Postgres pooler" });
    await create({ slug: "in-rule", title: "Rule", rule: "Ask POSTGRES first" });
    await create({ slug: "in-applies", title: "Applies", appliesWhen: "postgresql is used" });
    await create({ slug: "in-tag", title: "Tag", tags: ["postgres"] });
    await create({ slug: "postgres-slug", title: "Slug" });
    await create({
      slug: "other",
      title: "Other",
      rationale: "postgres",
      notAppliesWhen: "postgres",
    });
    const page = await knowledge.listEntries(ada, { query: "postgres" });
    expect(page.items.map((entry) => entry.slug)).toEqual([
      "in-applies",
      "in-body",
      "in-rule",
      "postgres-slug",
      "in-tag",
    ]);
    expect(page.total).toBe(5);
    expect(Object.keys(page.items[1] ?? {}).sort()).toEqual(
      [
        "authorName",
        "private",
        "slug",
        "status",
        "summary",
        "tags",
        "title",
        "updatedAt",
        "verifiedAt",
      ].sort(),
    );
  });

  test("a tag filter matches one tag exactly whatever its case (S5)", async () => {
    await create({ slug: "pg", title: "Pg", tags: ["postgres"] });
    await create({ slug: "ci", title: "Ci", tags: ["ci"] });
    await create({ slug: "pg-near", title: "Near", tags: ["postgres-pool"] });
    expect(await slugs({ tag: "Postgres" })).toEqual(["pg"]);
    expect(await slugs({ tag: " CI " })).toEqual(["ci"]);
  });

  test("a status filter keeps that status only (S6)", async () => {
    await create({ slug: "d", title: "D", status: "draft" });
    await create({ slug: "a", title: "A", status: "active" });
    await create({ slug: "x", title: "X", status: "deprecated" });
    expect(await slugs({ status: "active" })).toEqual(["a"]);
  });

  test("query, tag and status combine with AND (S7)", async () => {
    const all = { title: "Pool sizing", tags: ["postgres"], status: "active" };
    await create({ slug: "all", ...all });
    await create({ slug: "no-query", ...all, title: "Sizing" });
    await create({ slug: "no-tag", ...all, tags: ["ci"] });
    await create({ slug: "no-status", ...all, status: "draft" });
    expect(await slugs({ query: "pool", tag: "Postgres", status: "active" })).toEqual(["all"]);
  });

  test("not verified for 180 days excludes 180 days ago, lists older ones oldest first (S8)", async () => {
    for (const [slug, days] of [
      ["fresh", 0],
      ["at-180", 180],
      ["at-180-and-a-half", 180.5],
      ["at-181", 181],
      ["at-400", 400],
    ] as const) {
      await create({ slug, title: slug === "at-400" ? "Z" : "A" });
      await setEntry(slug, { verifiedAt: daysAgo(days) });
    }
    expect(await slugs({ notVerifiedSinceDays: 180 })).toEqual(["at-400", "at-181"]);
    // An order without a sort turns the verification order round, it does not sort by title.
    expect(await slugs({ notVerifiedSinceDays: 180, order: "asc" })).toEqual(["at-400", "at-181"]);
    expect(await slugs({ notVerifiedSinceDays: 180, order: "desc" })).toEqual(["at-181", "at-400"]);
    expect(await slugs({ notVerifiedSinceDays: 180, sort: "title" })).toEqual(["at-181", "at-400"]);
  });

  test("ignores the NUL character, which the database refuses", async () => {
    await create({ slug: "env", title: "Env", tags: ["ci"] });
    expect(await slugs({ query: "\u0000" })).toEqual(["env"]);
    expect(await slugs({ query: "e\u0000nv", tag: "c\u0000i" })).toEqual(["env"]);
  });

  test("another member's private entry is never a hit, for a member, an admin or an impersonating admin (S9)", async () => {
    await create({ slug: "secret", title: "Secret", body: "postgres", tags: ["postgres"] });
    await create({ slug: "shared", title: "Shared", body: "postgres", private: false });
    const bob = await newMember("Bob");
    const admin = await newMember("Root", "admin");
    for (const principal of [bob, admin, { ...bob, impersonatorId: admin.member.userId }]) {
      expect(await slugs({}, principal)).toEqual(["shared"]);
      expect(await slugs({ query: "postgres" }, principal)).toEqual(["shared"]);
      expect(await slugs({ query: "secret" }, principal)).toEqual([]);
      expect(await slugs({ tag: "postgres" }, principal)).toEqual([]);
    }
    expect(
      await slugs({ query: "postgres" }, { ...ada, impersonatorId: admin.member.userId }),
    ).toEqual(["secret", "shared"]);
  });

  test("anonymous and deactivated callers are refused; a read_only token searches as its member (S10)", async () => {
    await create({ slug: "secret", title: "Secret", body: "postgres" });
    await create({ slug: "shared", title: "Shared", body: "postgres", private: false });
    const bob = await newMember("Bob");
    await create({ slug: "bobs", title: "Bobs", body: "postgres" }, bob);
    await create({ slug: "unrelated", title: "Unrelated" });
    await create(
      { slug: "bobs-active", title: "Bobs active", body: "postgres", status: "active" },
      bob,
    );
    const options = { query: "postgres", status: "draft" } as const;
    expect(await slugs(options, readOnly(ada))).toEqual(await slugs(options, ada));
    expect(await slugs(options, readOnly(ada))).toEqual(["secret", "shared"]);
    expect(await slugs(options, readOnly(bob))).toEqual(["bobs", "shared"]);
    const gone = await newMember("Gone");
    await deactivate(gone.member.userId);
    for (const principal of [anonymous, gone]) {
      await expect(knowledge.listEntries(principal, options)).rejects.toBeInstanceOf(
        AuthenticationError,
      );
    }
  });

  test("sorts by status draft, active, deprecated, and by updatedAt, either way (S13)", async () => {
    await create({ slug: "x", title: "A", status: "deprecated" });
    await create({ slug: "a", title: "B", status: "active" });
    await create({ slug: "d", title: "C", status: "draft" });
    await setEntry("x", { updatedAt: daysAgo(1) });
    await setEntry("d", { updatedAt: daysAgo(2) });
    expect(await slugs({ sort: "status", order: "asc" })).toEqual(["d", "a", "x"]);
    expect(await slugs({ sort: "status" })).toEqual(["d", "a", "x"]);
    expect(await slugs({ sort: "status", order: "desc" })).toEqual(["x", "a", "d"]);
    expect(await slugs({ sort: "updatedAt" })).toEqual(["d", "x", "a"]);
    expect(await slugs({ sort: "updatedAt", order: "desc" })).toEqual(["a", "x", "d"]);
    expect(await slugs({ sort: "title", order: "desc" })).toEqual(["d", "a", "x"]);
  });

  test("pages the filtered list and counts its total", async () => {
    for (let index = 0; index < 5; index += 1) {
      await create({ slug: `hit-${index}`, title: `Hit ${index}` });
    }
    await create({ slug: "miss", title: "Miss" });
    const page = await knowledge.listEntries(ada, { query: "hit", limit: 2, offset: 2 });
    expect(page).toMatchObject({ total: 5, limit: 2, offset: 2 });
    expect(page.items.map((entry) => entry.slug)).toEqual(["hit-2", "hit-3"]);
  });

  test.each([
    { status: "published" },
    { sort: "relevance" },
    { order: "up" },
    { notVerifiedSinceDays: -1 },
    { notVerifiedSinceDays: 1.5 },
  ])("refuses the invalid option %o", async (options) => {
    await expect(knowledge.listEntries(ada, options as ListEntriesOptions)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  test("a text search over 100 entries answers in under 1 second (S15)", async () => {
    for (let index = 0; index < 100; index += 1) {
      await create({
        slug: `entry-${index}`,
        title: `Entry ${index}`,
        body: index % 10 === 0 ? "Uses the postgres pooler" : "Plain text",
        private: index % 2 === 0,
      });
    }
    const start = performance.now();
    const page = await knowledge.listEntries(ada, { query: "postgres pooler" });
    expect(performance.now() - start).toBeLessThan(1000);
    expect(page.total).toBe(10);
  });
});

describe("update", () => {
  let bob: MemberPrincipal;
  beforeEach(async () => {
    bob = await newMember("Bob");
    await create({ slug: "shared", private: false });
  });

  const read = (slug = "shared") => knowledge.getEntry(ada, slug);
  /** The whole entry as last read, with `values` changed. */
  async function edit(values: Partial<UpdateEntryInput> = {}): Promise<UpdateEntryInput> {
    const entry = await read();
    const { title, summary, tags, appliesWhen, notAppliesWhen, rule, rationale } = entry;
    const { alternatives, body, status, updatedAt } = entry;
    return {
      title,
      summary,
      tags,
      appliesWhen,
      notAppliesWhen,
      rule,
      rationale,
      alternatives,
      body,
      status,
      private: entry.private,
      expectedUpdatedAt: updatedAt,
      ...values,
    };
  }
  const update = async (values: Partial<UpdateEntryInput>, principal: Principal = bob) =>
    knowledge.updateEntry(principal, "shared", await edit(values));
  const updates = async () => (await history()).filter((line) => line.action === "update");
  const snapshot = async () => ({ entries: await stored(), history: await history() });

  test("by another member keeps the author and the slug, and records the changed fields", async () => {
    const before = await read();
    // A slug sent with the input is ignored.
    await update({ title: "New title", tags: ["ci"], body: "Text", slug: "other" } as object);

    const after = await read();
    expect(after).toMatchObject({ slug: "shared", authorId: before.authorId, title: "New title" });
    expect(after.verifiedAt).toEqual(before.verifiedAt);
    // Strictly later, although the clock of the tests does not move.
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime() + 1);
    expect(await updates()).toMatchObject([
      {
        entryId: before.id,
        userId: bob.member.userId,
        fields: ["title", "tags", "body"],
        createdAt: after.updatedAt,
      },
    ]);
  });

  test("lets any status change to any other", async () => {
    for (const status of ["deprecated", "active", "draft", "deprecated", "draft", "active"]) {
      await update({ status });
      expect((await read()).status).toBe(status);
    }
  });

  test("lets only the author make a shared entry private, even after another's edit", async () => {
    await update({ title: "Edited by Bob" });
    const before = await snapshot();
    await expect(update({ private: true })).rejects.toThrow(
      new ForbiddenError("Only the original author can make this entry private"),
    );
    expect(await snapshot()).toEqual(before);
    expect((await knowledge.getEntryForEdit(bob, "shared")).canMakePrivate).toBe(false);
    expect((await knowledge.getEntryForEdit(ada, "shared")).canMakePrivate).toBe(true);

    await update({ private: true }, ada);
    expect((await read()).private).toBe(true);
    expect((await updates()).at(-1)?.fields).toEqual(["private"]);
  });

  test.each(["with", "without"])("refuses a stale input %s changes", async (kind) => {
    const stale = await edit(kind === "with" ? { rule: "Mine" } : {});
    await update({ title: "Theirs" }, ada);
    const before = await snapshot();

    await expect(knowledge.updateEntry(bob, "shared", stale)).rejects.toMatchObject({
      code: "entry_changed",
      message: "This entry was changed by someone else. Reload it and retry.",
    });
    expect(await snapshot()).toEqual(before);
  });

  test("gives one winner to two simultaneous saves", async () => {
    const [first, second] = [await edit({ title: "First" }), await edit({ title: "Second" })];
    const results = await Promise.allSettled([
      knowledge.updateEntry(ada, "shared", first),
      knowledge.updateEntry(bob, "shared", second),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((result) => result.status === "rejected")?.reason).toBeInstanceOf(
      ConflictError,
    );
    expect(await updates()).toHaveLength(1);
  });

  test("writes nothing when nothing changes, untrimmed and CRLF differences included", async () => {
    await update({ rule: "a\nb", tags: ["ci"] });
    const before = await snapshot();

    await update({});
    await update({
      title: `  ${required.title} `,
      rule: "a\r\nb\n",
      tags: [" CI ", "ci", ""],
      body: " \r\n ",
    });
    expect(await snapshot()).toEqual(before);
  });

  test("applies the limits of creation and writes nothing", async () => {
    const before = await snapshot();
    await expect(
      update({ title: " ", summary: "a".repeat(301), status: "gone", tags: ["not ok"] }),
    ).rejects.toMatchObject({
      problems: { title: "required", summary: "too_long", status: "invalid", tags: "invalid" },
    });
    expect(await snapshot()).toEqual(before);
  });

  test.each(["deleted", "made private"])("does not find an entry %s meanwhile", async (kind) => {
    const stale = await edit({ title: "Mine" });
    if (kind === "deleted") await knowledge.deleteEntry(ada, "shared");
    else await update({ private: true }, ada);
    const before = await snapshot();

    await expect(knowledge.updateEntry(bob, "shared", stale)).rejects.toThrow(NotFoundError);
    expect(await snapshot()).toEqual(before);
  });

  test("of a private entry is for its author, also impersonated, and no admin", async () => {
    await update({ private: true }, ada);
    const admin = await newMember("Root", "admin");
    const input = await edit({ title: "Changed" });
    const before = await snapshot();

    for (const principal of [bob, admin, { ...bob, impersonatorId: admin.member.userId }]) {
      await expect(knowledge.updateEntry(principal, "shared", input)).rejects.toThrow(
        NotFoundError,
      );
      await expect(knowledge.getEntryForEdit(principal, "shared")).rejects.toThrow(NotFoundError);
    }
    expect(await snapshot()).toEqual(before);

    await knowledge.updateEntry({ ...ada, impersonatorId: admin.member.userId }, "shared", input);
    expect((await read()).title).toBe("Changed");
  });

  test.each(["anonymous", "deactivated", "read_only"])("is refused to %s callers", async (kind) => {
    const input = await edit({ title: "Changed" });
    const principal = kind === "anonymous" ? anonymous : kind === "read_only" ? readOnly(ada) : bob;
    if (kind === "deactivated") await deactivate(bob.member.userId);
    const before = await snapshot();

    await expect(knowledge.updateEntry(principal, "shared", input)).rejects.toThrow(
      kind === "read_only" ? ForbiddenError : AuthenticationError,
    );
    expect(await snapshot()).toEqual(before);
  });
});

describe("verification and deletion", () => {
  let bob: MemberPrincipal;
  let admin: MemberPrincipal;
  beforeEach(async () => {
    bob = await newMember("Bob");
    admin = await newMember("Root", "admin");
  });

  const DAY = 24 * 60 * 60 * 1000;
  const past = new Date("2025-01-01T00:00:00.000Z");
  const slug = "environment-variables";

  /** An entry last written and verified long before the clock of the services. */
  async function createOld(values: Partial<EntryInput> = {}) {
    await create(values);
    await db.update(entries).set({ verifiedAt: past, createdAt: past, updatedAt: past });
  }
  const snapshot = async () => ({ entries: await stored(), history: await history() });

  const actions = [
    ["verifyEntry", (principal: Principal) => knowledge.verifyEntry(principal, slug)],
    ["deleteEntry", (principal: Principal) => knowledge.deleteEntry(principal, slug)],
  ] as const;

  test.each(["draft", "active", "deprecated"])(
    "verifying a %s entry moves verifiedAt only and writes one line",
    async (status) => {
      await createOld({ status, private: false });
      const [before] = await stored();

      await knowledge.verifyEntry(bob, slug);

      expect(await stored()).toEqual([{ ...before, verifiedAt: now }]);
      expect((await history()).slice(1)).toMatchObject([
        {
          entryId: before?.id,
          userId: bob.member.userId,
          action: "update",
          fields: ["verifiedAt"],
          createdAt: now,
        },
      ]);
    },
  );

  test("verifies an entry edited since the caller read it, keeping that edit", async () => {
    await createOld({ private: false });
    const read = await knowledge.getEntry(ada, slug);
    await knowledge.updateEntry(bob, slug, {
      ...required,
      title: "Edited meanwhile",
      private: false,
      status: "active",
      expectedUpdatedAt: read.updatedAt,
    });
    const [edited] = await stored();

    await knowledge.verifyEntry(ada, slug);

    expect(await stored()).toEqual([{ ...edited, verifiedAt: now }]);
  });

  test.each([
    ["180 days", 180 * DAY, null],
    ["just under 181 days", 181 * DAY - 1, null],
    ["181 days", 181 * DAY, 181],
  ])("%s after the verification, reports %s days unverified", async (_, age, days) => {
    for (const status of ["draft", "active", "deprecated"]) {
      await create({ slug: status, status });
    }
    await db.update(entries).set({ verifiedAt: new Date(now.getTime() - age) });
    for (const status of ["draft", "active", "deprecated"]) {
      expect((await knowledge.getEntry(ada, status)).notVerifiedDays).toBe(days);
    }
  });

  test("deletes the entry, keeps its history, and does not find it a second time", async () => {
    await create();
    const [entry] = await stored();

    await knowledge.deleteEntry(ada, slug);

    expect(await stored()).toEqual([]);
    expect(await history()).toMatchObject([
      { entryId: entry?.id, action: "create" },
      {
        entryId: entry?.id,
        userId: ada.member.userId,
        action: "delete",
        fields: [],
        createdAt: now,
      },
    ]);
    const before = await snapshot();
    for (const [, act] of actions) {
      await expect(act(ada)).rejects.toThrow(new NotFoundError("Entry not found"));
    }
    expect(await snapshot()).toEqual(before);
  });

  test("starts a new history for a slug used again", async () => {
    await create();
    const [first] = await stored();
    await knowledge.deleteEntry(ada, slug);
    await create();
    const [second] = await stored();

    expect(second?.id).not.toBe(first?.id);
    const lines = await history();
    expect(lines.filter((line) => line.entryId === second?.id)).toMatchObject([
      { action: "create" },
    ]);
  });

  describe.each(actions)("%s rights", (_, act) => {
    test.each(["anonymous", "deactivated", "read_only"])(
      "is refused to %s callers and writes nothing",
      async (kind) => {
        await createOld({ private: false });
        const principal =
          kind === "anonymous" ? anonymous : kind === "read_only" ? readOnly(ada) : ada;
        if (kind === "deactivated") await deactivate(ada.member.userId);
        const before = await snapshot();

        await expect(act(principal)).rejects.toThrow(
          kind === "read_only" ? ForbiddenError : AuthenticationError,
        );
        expect(await snapshot()).toEqual(before);
      },
    );

    test.each(["another member", "admin", "impersonating admin"])(
      "does not find a private entry for %s",
      async (kind) => {
        await createOld();
        const principal =
          kind === "admin"
            ? admin
            : kind === "another member"
              ? bob
              : { ...bob, impersonatorId: admin.member.userId };
        const before = await snapshot();

        await expect(act(principal)).rejects.toThrow(new NotFoundError("Entry not found"));
        expect(await snapshot()).toEqual(before);
      },
    );

    test.each(["author", "impersonated author", "another member", "admin"])(
      "is open to %s",
      async (kind) => {
        const mine = kind === "author" || kind === "impersonated author";
        await createOld({ private: mine });
        const principal = {
          author: ada,
          "impersonated author": { ...ada, impersonatorId: admin.member.userId },
          "another member": bob,
          admin,
        }[kind] as MemberPrincipal;

        await act(principal);

        expect((await history()).at(-1)).toMatchObject({ userId: principal.member.userId });
        expect(await history()).toHaveLength(2);
      },
    );
  });
});

describe("history reading", () => {
  const slug = "environment-variables";
  const read = (principal: Principal = ada, cursor?: number) =>
    knowledge.getEntryHistory(principal, slug, cursor);
  const update = async (values: Partial<EntryInput>) => {
    const { updatedAt } = await knowledge.getEntry(ada, slug);
    await knowledge.updateEntry(ada, slug, {
      ...required,
      private: false,
      status: "draft",
      ...values,
      expectedUpdatedAt: updatedAt,
    });
  };

  test("gives the lines most recent first, with date, name, action and changed fields", async () => {
    await create({ private: false });
    await update({ title: "Env", rule: "Once" });
    const bob = await newMember("Bob");
    await knowledge.verifyEntry(bob, slug);

    expect(await read()).toEqual({
      lines: [
        {
          id: 3,
          createdAt: now,
          userName: "Bob",
          action: "update",
          fields: ["verifiedAt"],
        },
        {
          id: 2,
          createdAt: new Date(now.getTime() + 1),
          userName: "Ada",
          action: "update",
          fields: ["title", "rule"],
        },
        { id: 1, createdAt: now, userName: "Ada", action: "create", fields: [] },
      ],
      hasMore: false,
    });
  });

  test("gives 150 lines as 100 then 50, with no duplicate or gap", async () => {
    await create();
    const [entry] = await stored();
    await db.insert(entryHistory).values(
      Array.from({ length: 149 }, () => ({
        entryId: entry?.id as string,
        userId: ada.member.userId,
        action: "update" as const,
        fields: ["rule"],
        createdAt: now,
      })),
    );

    const first = await read();
    const second = await read(ada, first.lines.at(-1)?.id);

    expect([first.lines.length, first.hasMore]).toEqual([100, true]);
    expect([second.lines.length, second.hasMore]).toEqual([50, false]);
    expect([...first.lines, ...second.lines].map((line) => line.id)).toEqual(
      Array.from({ length: 150 }, (_, index) => 150 - index),
    );
  });

  test("says that no line follows a history of exactly 100", async () => {
    await create();
    for (let count = 1; count < 100; count++) await knowledge.verifyEntry(ada, slug);
    const page = await read();
    expect([page.lines.length, page.hasMore]).toEqual([100, false]);
  });

  test("names a renamed member by the new name, as the owner too", async () => {
    await create();
    await rename(ada.member.userId, "Countess");

    expect((await read()).lines).toMatchObject([{ userName: "Countess" }]);
    expect((await knowledge.getEntry(ada, slug)).authorName).toBe("Countess");
  });

  test("starts anew for a slug used again", async () => {
    await create();
    await knowledge.verifyEntry(ada, slug);
    await knowledge.deleteEntry(ada, slug);
    await expect(read()).rejects.toThrow(new NotFoundError("Entry not found"));

    await create();
    expect((await read()).lines).toMatchObject([{ action: "create" }]);
  });

  test("of a private entry is for its author only, and shows its lines once shared", async () => {
    await create();
    await knowledge.verifyEntry(ada, slug);
    const bob = await newMember("Bob");
    const admin = await newMember("Root", "admin");
    const impersonating: Principal = { ...bob, impersonatorId: admin.member.userId };
    const asAuthor: Principal = { ...ada, impersonatorId: admin.member.userId };
    const hidden = new NotFoundError("Entry not found");

    for (const principal of [ada, readOnly(ada), asAuthor]) {
      expect((await read(principal)).lines).toHaveLength(2);
    }
    for (const principal of [bob, readOnly(bob), admin, impersonating]) {
      await expect(read(principal)).rejects.toThrow(hidden);
    }
    await expect(knowledge.getEntryHistory(bob, "missing")).rejects.toThrow(hidden);

    await update({ private: false });
    for (const principal of [ada, bob, readOnly(bob), admin, impersonating]) {
      expect((await read(principal)).lines.map((line) => line.fields)).toEqual([
        ["private"],
        ["verifiedAt"],
        [],
      ]);
    }
  });

  test("is refused to anonymous and deactivated callers", async () => {
    await create({ private: false });
    const bob = await newMember("Bob");
    await deactivate(bob.member.userId);

    for (const principal of [anonymous, bob, readOnly(bob)]) {
      await expect(read(principal)).rejects.toThrow(AuthenticationError);
    }
  });
});
