import { requirePrincipal } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "./route.ts";

vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  requirePrincipal: vi.fn(),
}));

const mocked = vi.mocked(requirePrincipal);
const testKnowledge = await createTestKnowledge();
const testAuth = await createTestAuth();

afterAll(async () => {
  await testKnowledge.close();
  await testAuth.close();
});

beforeEach(async () => {
  await testKnowledge.reset();
  await testAuth.reset();
  mocked.mockReset();
  mocked.mockResolvedValue(await testKnowledge.newMember("Ada"));
});

describe("GET /api/consult/categories", () => {
  test("returns an empty list (S13)", async () => {
    const body = await (await GET(new Request("http://localhost/api/consult/categories"))).json();
    expect(body).toEqual({ items: [] });
  });
});
