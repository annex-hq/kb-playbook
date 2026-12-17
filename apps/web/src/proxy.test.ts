import { anonymous, type Principal } from "@annex-hq/auth";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { resolvePrincipal } = vi.hoisted(() => ({ resolvePrincipal: vi.fn() }));
vi.mock(import("@annex-hq/auth"), async (importOriginal) => ({
  ...(await importOriginal()),
  resolvePrincipal,
}));

const { proxy, config } = await import("./proxy");

const member: Principal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};
const request = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie: `session=${cookie}` } : {},
  });

beforeEach(() => resolvePrincipal.mockReset());

describe("proxy", () => {
  test("redirects a signed-out request to sign-in with its own path as return address", async () => {
    resolvePrincipal.mockResolvedValue(anonymous);
    const response = await proxy(request("/entries?tag=a"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/sign-in?next=%2Fentries%3Ftag%3Da",
    );
  });

  test("resolves the principal from the session cookie and lets a member through", async () => {
    resolvePrincipal.mockResolvedValue(member);
    const response = await proxy(request("/entries", "abc"));
    expect(resolvePrincipal).toHaveBeenCalledWith({ cookie: "abc" });
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  test.each(["/setup", "/sign-in", "/invitation/abc"])(
    "lets a signed-out request reach %s",
    async (path) => {
      resolvePrincipal.mockResolvedValue(anonymous);
      expect((await proxy(request(path))).headers.get("location")).toBeNull();
    },
  );

  test("leaves static assets and the crawler file out of the matcher", () => {
    const pattern = new RegExp(`^${config.matcher[0]}$`);
    expect(pattern.test("/entries")).toBe(true);
    expect(pattern.test("/_next/static/a.js")).toBe(false);
    expect(pattern.test("/robots.txt")).toBe(false);
  });

  test("leaves the bearer-authenticated channels out of the matcher", () => {
    const pattern = new RegExp(`^${config.matcher[0]}$`);
    expect(pattern.test("/mcp/consult")).toBe(false);
    expect(pattern.test("/api/entries")).toBe(false);
    expect(pattern.test("/mcp")).toBe(false);
    expect(pattern.test("/mcpx")).toBe(true);
  });
});
