// The consult acceptance scenarios on the knowledge services (`activeOnly`).
import {
  AuthenticationError,
  type MemberPrincipal,
  NotFoundError,
  type Principal,
  ValidationError,
} from "@annex-hq/auth";
import { entries } from "@annex-hq/database";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import type { EntryInput } from "./input.ts";
import { toConsultGetItem, toConsultIndexItem } from "./service.ts";
import { createTestKnowledge } from "./testing.ts";

const now = new Date("2026-03-04T05:06:07.089Z");
const { knowledge, db, newMember, deactivate, reset, close } = await createTestKnowledge({
  clock: () => now,
});
afterAll(close);

let ada: MemberPrincipal;
beforeEach(async () => {
  await reset();
  ada = await newMember("Ada");
});

const required = {
  summary: "When reading a variable",
  appliesWhen: "A variable is read",
  rule: "Validate it once",
  rationale: "One place fails",
};
const create = (values: Partial<EntryInput> = {}, principal: Principal = ada) =>
  knowledge.createEntry(principal, { title: values.slug ?? "title", ...required, ...values });

const readOnly = (member: MemberPrincipal): MemberPrincipal => ({
  ...member,
  credential: { kind: "token", scope: "read_only" },
});

describe("consult knowledge", () => {
  test("S1: list active returns only visible actives without authorName", async () => {
    await create({ slug: "draft", title: "Draft" });
    await create({ slug: "deprecated", title: "Old", status: "deprecated" });
    await create({ slug: "secret", title: "Secret", status: "active" });
    await create({ slug: "shared", title: "Shared", status: "active", private: false });
    const bob = await newMember("Bob");
    await create({ slug: "bobs-secret", title: "Bob secret", status: "active" }, bob);

    const page = await knowledge.listEntries(ada, { activeOnly: true });
    expect(page.items.map((entry) => entry.slug)).toEqual(["secret", "shared"]);
    for (const raw of page.items) {
      expect(raw.status).toBe("active");
      const item = toConsultIndexItem(raw);
      expect(Object.hasOwn(item, "authorName")).toBe(false);
    }
    expect(
      (await knowledge.listEntries(bob, { activeOnly: true })).items.map((e) => e.slug),
    ).toEqual(["bobs-secret", "shared"]);
  });

  test("S2: get active returns consult fields with category null and no owner or history", async () => {
    await create({
      slug: "shared",
      title: "Shared",
      status: "active",
      private: false,
      appliesWhen: "always",
      rule: "Do it",
      rationale: "Because",
    });
    const entry = await knowledge.getEntry(ada, "shared", { activeOnly: true });
    const shaped = toConsultGetItem(entry);
    expect(shaped).toMatchObject({
      slug: "shared",
      title: "Shared",
      category: null,
      status: "active",
      appliesWhen: "always",
      rule: "Do it",
      rationale: "Because",
    });
    expect(shaped).not.toHaveProperty("authorName");
    expect(shaped).not.toHaveProperty("authorId");
    expect(shaped).not.toHaveProperty("notVerifiedDays");
  });

  test("S3: own draft or deprecated get and list behave like missing", async () => {
    await create({ slug: "draft", title: "Draft" });
    await create({ slug: "deprecated", title: "Old", status: "deprecated" });
    await create({ slug: "active", title: "Active", status: "active", private: false });

    const missing = await knowledge.getEntry(ada, "nothing").catch((error: unknown) => error);
    expect(missing).toBeInstanceOf(NotFoundError);
    for (const slug of ["draft", "deprecated"]) {
      await expect(knowledge.getEntry(ada, slug, { activeOnly: true })).rejects.toEqual(missing);
    }
  });

  test("S4: another member's private active answers like missing", async () => {
    await create({ slug: "secret", title: "Secret", status: "active" });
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

  test("S5: q, tag and notVerified combine with AND on actives only", async () => {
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

  test("S6: defaults to 100 items with total 150 and caps limit at 200", async () => {
    for (let index = 0; index < 150; index += 1) {
      await create({
        slug: `e-${String(index).padStart(3, "0")}`,
        title: `Entry ${index}`,
        status: "active",
        private: false,
      });
    }
    const page = await knowledge.listEntries(ada, { activeOnly: true });
    expect(page).toMatchObject({ total: 150, limit: 100, offset: 0 });
    expect(page.items).toHaveLength(100);

    const capped = await knowledge.listEntries(ada, { activeOnly: true, limit: 500 });
    expect(capped.limit).toBe(200);
    expect(capped.items).toHaveLength(150);
  });

  test("S7: refuses bad limit, offset and sort with every invalid field named", async () => {
    await expect(
      knowledge.listEntries(ada, {
        activeOnly: true,
        limit: -1,
        offset: -1,
        sort: "nope" as "title",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      knowledge.listEntries(ada, {
        activeOnly: true,
        limit: -1,
        offset: -1,
        sort: "nope" as "title",
      }),
    ).rejects.toMatchObject({
      fields: expect.arrayContaining(["limit", "offset", "sort"]),
    });
  });

  test("S10: impersonating admin sees the impersonated member's consult results", async () => {
    await create({ slug: "secret", title: "Secret", status: "active" });
    await create({ slug: "shared", title: "Shared", status: "active", private: false });
    const admin = await newMember("Root", "admin");
    const impersonating: Principal = { ...ada, impersonatorId: admin.member.userId };

    expect(
      (await knowledge.listEntries(impersonating, { activeOnly: true })).items.map((e) => e.slug),
    ).toEqual(["secret", "shared"]);
    expect((await knowledge.getEntry(impersonating, "secret", { activeOnly: true })).slug).toBe(
      "secret",
    );
    expect(
      (await knowledge.listEntries(admin, { activeOnly: true })).items.map((e) => e.slug),
    ).toEqual(["shared"]);
  });

  test("S9: read_only token sees the same consult list and get as its member", async () => {
    await create({ slug: "secret", title: "Secret", status: "active" });
    await create({ slug: "shared", title: "Shared", status: "active", private: false });

    const memberList = await knowledge.listEntries(ada, { activeOnly: true });
    const tokenList = await knowledge.listEntries(readOnly(ada), { activeOnly: true });
    expect(tokenList.items.map((e) => e.slug)).toEqual(memberList.items.map((e) => e.slug));

    const memberGet = await knowledge.getEntry(ada, "secret", { activeOnly: true });
    const tokenGet = await knowledge.getEntry(readOnly(ada), "secret", { activeOnly: true });
    expect(tokenGet.slug).toBe(memberGet.slug);

    const gone = await newMember("Gone");
    await deactivate(gone.member.userId);
    await expect(knowledge.listEntries(gone, { activeOnly: true })).rejects.toBeInstanceOf(
      AuthenticationError,
    );
  });
});
