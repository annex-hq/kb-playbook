// The consult acceptance scenarios on the API route handlers.
import { type MemberPrincipal, requirePrincipal } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { apiRoutes } from "../../../lib/api/routes.ts";
import { GET as categories } from "./categories/route.ts";
import { GET as getEntry } from "./entries/[slug]/route.ts";
import { GET as listEntries } from "./entries/route.ts";

const server = vi.hoisted(() => ({
  knowledge: null as Awaited<ReturnType<typeof createTestKnowledge>>["knowledge"] | null,
}));

vi.mock("@annex-hq/knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@annex-hq/knowledge")>();
  return {
    ...real,
    listEntries: (...args: Parameters<typeof real.listEntries>) => {
      if (!server.knowledge) throw new Error("test knowledge not initialised");
      return server.knowledge.listEntries(...args);
    },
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

const unauthenticated = { error: { code: "unauthenticated", message: "Authentication required" } };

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

const list = (query = "", headers: Record<string, string> = {}) =>
  listEntries(new Request(`http://localhost/api/consult/entries${query}`, { headers }));

const get = (slug: string, headers: Record<string, string> = {}) =>
  getEntry(new Request(`http://localhost/api/consult/entries/${slug}`, { headers }), {
    params: Promise.resolve({ slug }),
  });

describe("consult API", () => {
  test("S1: list active returns only visible actives without authorName", async () => {
    await entry("draft");
    await entry("deprecated", { status: "deprecated" });
    await entry("secret", { status: "active" });
    await entry("shared", { status: "active", private: false });

    const body = await (await list()).json();
    expect(body.total).toBe(2);
    expect(body.items.map((item: { slug: string }) => item.slug)).toEqual(["secret", "shared"]);
    for (const item of body.items) {
      expect(item.status).toBe("active");
      expect(item).not.toHaveProperty("authorName");
    }
  });

  test("S2: get returns active consult fields with category null and no owner", async () => {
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

  test("S3: own draft is omitted from the index and get answers 404", async () => {
    await entry("draft");
    await entry("shared", { status: "active", private: false });

    const index = await (await list()).json();
    expect(index.items.map((item: { slug: string }) => item.slug)).toEqual(["shared"]);

    const response = await get("draft");
    expect(response.status).toBe(404);
    const missing = await get("missing");
    expect((await missing.json()).error).toEqual((await response.json()).error);
  });

  test("S4: another member's private active answers 404", async () => {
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

  test("S5: q and tag combine with AND on actives only", async () => {
    await entry("hit", {
      status: "active",
      private: false,
      summary: "postgres guide",
      tags: ["env-vars"],
    });
    await entry("draft-hit", { summary: "postgres", tags: ["env-vars"] });
    await entry("miss", { status: "active", private: false, summary: "plain" });

    const filtered = await (await list("?q=postgres&tag=env-vars")).json();
    expect(filtered.items.map((item: { slug: string }) => item.slug)).toEqual(["hit"]);
  });

  test("S6: defaults to limit 100 and caps a higher limit at 200", async () => {
    for (let index = 0; index < 150; index += 1) {
      await entry(`e-${String(index).padStart(3, "0")}`, { status: "active", private: false });
    }
    const page = await (await list()).json();
    expect(page).toMatchObject({ total: 150, limit: 100, offset: 0 });
    expect(page.items).toHaveLength(100);

    const capped = await (await list("?limit=500")).json();
    expect(capped.limit).toBe(200);
    expect(capped.items).toHaveLength(150);
  });

  test("S7: answers 422 validation_failed with fields", async () => {
    const listResponse = await list("?limit=-1&sort=nope&notVerified=yes");
    const listBody = await listResponse.json();
    expect(listResponse.status).toBe(422);
    expect(listBody.error.code).toBe("validation_failed");
    expect(listBody.error.fields).toEqual(expect.arrayContaining(["limit", "sort", "notVerified"]));

    const slugResponse = await get("Not_Valid");
    expect(slugResponse.status).toBe(422);
    expect((await slugResponse.json()).error.fields).toEqual(["slug"]);
  });

  test("S8: answers 401 without a token, with cookie only, unknown token and deactivated member", async () => {
    mocked.mockImplementation(async (options) => testAuth.auth.requirePrincipal(options));
    const { member, token } = await testAuth.newMemberWithToken("Api");

    expect((await list()).status).toBe(401);
    expect((await list("", { cookie: "session=abc" })).status).toBe(401);
    expect((await list("", { authorization: "Bearer kb_nope" })).status).toBe(401);
    await testAuth.deactivate(member.member.userId);
    const response = await list("", { authorization: `Bearer ${token}` });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(await response.json()).toEqual(unauthenticated);
  });

  test("S9: read_only token sees the same list and get as its member", async () => {
    await entry("secret", { status: "active" });
    await entry("shared", { status: "active", private: false });

    mocked.mockResolvedValue(readOnly(ada));
    const readOnlyList = await (await list()).json();
    mocked.mockResolvedValue(ada);
    const memberList = await (await list()).json();
    expect(readOnlyList.items.map((item: { slug: string }) => item.slug)).toEqual(
      memberList.items.map((item: { slug: string }) => item.slug),
    );

    mocked.mockResolvedValue(readOnly(ada));
    const readOnlySlug = (await (await get("secret")).json()).slug;
    mocked.mockResolvedValue(ada);
    expect((await (await get("secret")).json()).slug).toBe(readOnlySlug);
  });

  test("S10: impersonating admin sees the impersonated member's consult results", async () => {
    await entry("secret", { status: "active" });
    await entry("shared", { status: "active", private: false });
    const admin = await testKnowledge.newMember("Root", "admin");

    mocked.mockResolvedValue({ ...ada, impersonatorId: admin.member.userId });
    const impersonatingBody = await (await list()).json();
    expect(impersonatingBody.items.map((item: { slug: string }) => item.slug)).toEqual([
      "secret",
      "shared",
    ]);
    expect((await (await get("secret")).json()).slug).toBe("secret");
  });

  test("S12: returns all 100 visible actives in one call with default pagination", async () => {
    for (let index = 0; index < 100; index += 1) {
      await entry(`e-${index}`, { status: "active", private: false });
    }
    const body = await (await list()).json();
    expect(body.total).toBe(100);
    expect(body.items).toHaveLength(100);
  });

  test("S13: categories returns an empty list", async () => {
    const body = await (
      await categories(new Request("http://localhost/api/consult/categories"))
    ).json();
    expect(body).toEqual({ items: [] });
  });

  test("S14: consult OpenAPI documents GET consult reads only", () => {
    const consult = apiRoutes.filter((route) => route.surface === "consult");
    expect(consult.map((route) => route.method).sort()).toEqual(["get", "get", "get", "get"]);
    expect(consult.map((route) => route.path).sort()).toEqual([
      "/api/consult/categories",
      "/api/consult/entries",
      "/api/consult/entries/{slug}",
      "/api/openapi.json",
    ]);
  });
});
