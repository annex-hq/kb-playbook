import {
  AuthenticationError,
  anonymous,
  ForbiddenError,
  type MemberPrincipal,
  NotFoundError,
  type Principal,
} from "@annex-hq/auth";
import { entries, entryHistory } from "@annex-hq/database";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { ConflictError, EntryValidationError } from "./errors.ts";
import type { EntryInput } from "./input.ts";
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

describe("rights", () => {
  const slugs = async (principal: Principal) =>
    (await knowledge.listEntries(principal)).map((entry) => entry.slug);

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

test("the list is sorted by title, A to Z, whatever the case and accents", async () => {
  expect(await knowledge.listEntries(ada)).toEqual([]);
  for (const title of ["zeta", "Éclair", "Beta", "alpha"]) await create({ title });
  expect((await knowledge.listEntries(ada)).map((entry) => entry.title)).toEqual([
    "alpha",
    "Beta",
    "Éclair",
    "zeta",
  ]);
});
