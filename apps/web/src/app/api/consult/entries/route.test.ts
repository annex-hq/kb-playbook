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
    listEntries: (...args: Parameters<typeof real.listEntries>) => {
      if (!server.knowledge) throw new Error("test knowledge not initialised");
      return server.knowledge.listEntries(...args);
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

const get = (query = "", headers: Record<string, string> = {}) =>
  GET(new Request(`http://localhost/api/consult/entries${query}`, { headers }));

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

describe("GET /api/consult/entries", () => {
  test("lists only visible active entries without authorName (S1, R2)", async () => {
    await entry("draft");
    await entry("deprecated", { status: "deprecated" });
    await entry("secret", { status: "active" });
    await entry("shared", { status: "active", private: false });

    const body = await (await get()).json();

    expect(body.total).toBe(2);
    expect(body.items.map((item: { slug: string }) => item.slug)).toEqual(["secret", "shared"]);
    for (const item of body.items) {
      expect(item.status).toBe("active");
      expect(item).not.toHaveProperty("authorName");
    }
  });

  test("combines q and tag on actives only (S5)", async () => {
    await entry("hit", {
      status: "active",
      private: false,
      summary: "postgres guide",
      tags: ["env-vars"],
    });
    await entry("draft-hit", { summary: "postgres", tags: ["env-vars"] });
    await entry("miss", { status: "active", private: false, summary: "plain" });

    const filtered = await (await get("?q=postgres&tag=env-vars")).json();
    expect(filtered.items.map((item: { slug: string }) => item.slug)).toEqual(["hit"]);
  });

  test("defaults to limit 100 and caps a higher limit at 200 (S6)", async () => {
    for (let index = 0; index < 150; index += 1) {
      await entry(`e-${String(index).padStart(3, "0")}`, { status: "active", private: false });
    }
    const page = await (await get()).json();
    expect(page).toMatchObject({ total: 150, limit: 100, offset: 0 });
    expect(page.items).toHaveLength(100);

    const capped = await (await get("?limit=500")).json();
    expect(capped.limit).toBe(200);
    expect(capped.items).toHaveLength(150);
  });

  test("answers 422 validation_failed with fields (S7)", async () => {
    const response = await get("?limit=-1&sort=nope&notVerified=yes");
    const body = await response.json();
    expect(response.status).toBe(422);
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.fields).toEqual(expect.arrayContaining(["limit", "sort", "notVerified"]));
  });

  test("answers 401 without a token, with cookie only, unknown token and deactivated member (S8)", async () => {
    mocked.mockImplementation(async (options) => testAuth.auth.requirePrincipal(options));
    const { member, token } = await testAuth.newMemberWithToken("Api");

    expect((await get()).status).toBe(401);
    expect((await get("", { cookie: "session=abc" })).status).toBe(401);
    expect((await get("", { authorization: "Bearer kb_nope" })).status).toBe(401);
    await testAuth.deactivate(member.member.userId);
    const response = await get("", { authorization: `Bearer ${token}` });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(await response.json()).toEqual(unauthenticated);
  });

  test("read_only and impersonating admin see the author's list (S9, S10)", async () => {
    await entry("secret", { status: "active" });
    await entry("shared", { status: "active", private: false });

    mocked.mockResolvedValue(readOnly(ada));
    const readOnlyBody = await (await get()).json();
    mocked.mockResolvedValue(ada);
    const memberBody = await (await get()).json();
    expect(readOnlyBody.items.map((item: { slug: string }) => item.slug)).toEqual(
      memberBody.items.map((item: { slug: string }) => item.slug),
    );

    const admin = await testKnowledge.newMember("Root", "admin");
    mocked.mockResolvedValue({ ...ada, impersonatorId: admin.member.userId });
    const impersonatingBody = await (await get()).json();
    expect(impersonatingBody.items.map((item: { slug: string }) => item.slug)).toEqual([
      "secret",
      "shared",
    ]);
  });
});
