import { createTestAuth } from "@annex-hq/auth/testing";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "./route.ts";

const testAuth = await createTestAuth();

vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  requirePrincipal: (...args: Parameters<typeof testAuth.auth.requirePrincipal>) =>
    testAuth.auth.requirePrincipal(...args),
}));

afterAll(testAuth.close);
beforeEach(testAuth.reset);

const get = (headers: Record<string, string> = {}) =>
  GET(new Request("http://localhost/api/openapi.json", { headers }));

const unauthenticated = { error: { code: "unauthenticated", message: "Authentication required" } };

describe("GET /api/openapi.json", () => {
  test("returns the specification to a valid token", async () => {
    const { token } = await testAuth.newMemberWithToken("Ada");

    const response = await get({ authorization: `Bearer ${token}` });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      openapi: "3.1.0",
      paths: {
        "/api/openapi.json": { get: expect.any(Object) },
        "/api/consult/entries": { get: expect.any(Object) },
      },
    });
  });

  test("also serves a read_only token", async () => {
    const { token } = await testAuth.newMemberWithToken("Ada", "read_only");

    expect((await get({ authorization: `Bearer ${token}` })).status).toBe(200);
  });

  test("answers 401 with the error body without a token", async () => {
    const response = await get();

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(unauthenticated);
  });

  test("answers 401 to an unknown token", async () => {
    const response = await get({ authorization: "Bearer kb_unknown" });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(unauthenticated);
  });

  test("answers 401 when the token's owner is deactivated", async () => {
    const { member, token } = await testAuth.newMemberWithToken("Ada");
    await testAuth.deactivate(member.member.userId);

    expect((await get({ authorization: `Bearer ${token}` })).status).toBe(401);
  });

  test("answers 401 to a request carrying only a valid session cookie", async () => {
    const member = await testAuth.newMember("Ada");
    const session = await testAuth.auth.createSession(member, { userId: member.member.userId });

    const response = await get({ cookie: `session=${session.token}` });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual(unauthenticated);
  });
});
