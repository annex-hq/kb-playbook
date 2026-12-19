import { type MemberPrincipal, requirePrincipal } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "./route.ts";

const server = vi.hoisted(() => ({
  knowledge: null as Awaited<ReturnType<typeof createTestKnowledge>>["knowledge"] | null,
}));

vi.mock("@annex-hq/knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@annex-hq/knowledge")>();
  return {
    ...real,
    getEntry: (...args: Parameters<typeof real.getEntry>) => {
      if (!server.knowledge) throw new Error("test knowledge not initialised");
      return server.knowledge.getEntry(...args);
    },
  };
});

vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  requirePrincipal: vi.fn(),
}));

const mocked = vi.mocked(requirePrincipal);
const testKnowledge = await createTestKnowledge();
server.knowledge = testKnowledge.knowledge;
const testAuth = await createTestAuth();

afterAll(async () => {
  await testKnowledge.close();
  await testAuth.close();
});

const readOnly = (member: MemberPrincipal): MemberPrincipal => ({
  ...member,
  credential: { kind: "token", scope: "read_only" },
});

const get = (slug: string, headers: Record<string, string> = {}) =>
  GET(new Request(`http://localhost/api/consult/entries/${slug}`, { headers }), {
    params: Promise.resolve({ slug }),
  });

let ada: MemberPrincipal;

beforeEach(async () => {
  await testKnowledge.reset();
  await testAuth.reset();
  mocked.mockReset();
  ada = await testKnowledge.newMember("Ada");
  mocked.mockResolvedValue(ada);
});

const entry = (slug: string, extra: Record<string, unknown> = {}) =>
  testKnowledge.knowledge.createEntry(ada, {
    title: slug,
    summary: "summary",
    appliesWhen: "when",
    rule: "rule",
    rationale: "why",
    slug,
    ...extra,
  });

describe("GET /api/consult/entries/{slug}", () => {
  test("returns active get payload without owner fields (S2)", async () => {
    await entry("shared", {
      status: "active",
      private: false,
      alternatives: "alt",
      body: "body",
    });

    const body = await (await get("shared")).json();

    expect(body).toMatchObject({
      slug: "shared",
      status: "active",
      category: null,
      rule: "rule",
      rationale: "why",
      alternatives: "alt",
      body: "body",
    });
    expect(body).not.toHaveProperty("authorName");
    expect(body).not.toHaveProperty("notVerifiedDays");
  });

  test("own draft answers 404 (S3)", async () => {
    await entry("draft");
    const response = await get("draft");
    expect(response.status).toBe(404);
    const missing = await get("missing");
    expect((await missing.json()).error).toEqual((await response.json()).error);
  });

  test("another member's private active answers 404 (S4)", async () => {
    await entry("secret", { status: "active" });
    const bob = await testKnowledge.newMember("Bob");
    const admin = await testKnowledge.newMember("Root", "admin");
    for (const principal of [
      bob,
      readOnly(bob),
      admin,
      { ...bob, impersonatorId: admin.member.userId },
    ]) {
      mocked.mockResolvedValue(principal);
      expect((await get("secret")).status).toBe(404);
    }
  });

  test("author's private active is visible", async () => {
    await entry("secret", { status: "active" });
    mocked.mockResolvedValue(readOnly(ada));
    const body = await (await get("secret")).json();
    expect(body.slug).toBe("secret");
  });

  test("malformed slug answers 422 (S7)", async () => {
    const response = await get("Not_Valid");
    expect(response.status).toBe(422);
    expect((await response.json()).error.fields).toEqual(["slug"]);
  });

  test("read_only and impersonating admin match member visibility (S9, S10)", async () => {
    await entry("secret", { status: "active" });
    const admin = await testKnowledge.newMember("Root", "admin");

    mocked.mockResolvedValue(readOnly(ada));
    const readOnlySlug = (await (await get("secret")).json()).slug;
    mocked.mockResolvedValue(ada);
    const memberSlug = (await (await get("secret")).json()).slug;
    expect(readOnlySlug).toBe(memberSlug);

    mocked.mockResolvedValue({ ...ada, impersonatorId: admin.member.userId });
    expect((await (await get("secret")).json()).slug).toBe("secret");
  });
});
