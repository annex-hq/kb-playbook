import { anonymous, type Principal } from "@annex-hq/auth";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { resolvePrincipal, get } = vi.hoisted(() => ({ resolvePrincipal: vi.fn(), get: vi.fn() }));
vi.mock(import("@annex-hq/auth"), async (importOriginal) => ({
  ...(await importOriginal()),
  resolvePrincipal,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get }) }));
// `cache` only memoizes inside a React server render; here it is the identity.
vi.mock("react", () => ({ cache: <T>(fn: T) => fn }));

const { getPrincipal } = await import("./principal");

const member: Principal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

beforeEach(() => {
  resolvePrincipal.mockReset();
  get.mockReset();
});

describe("getPrincipal", () => {
  test("resolves the principal of the session cookie", async () => {
    get.mockReturnValue({ value: "abc" });
    resolvePrincipal.mockResolvedValue(member);
    expect(await getPrincipal()).toBe(member);
    expect(get).toHaveBeenCalledWith("session");
    expect(resolvePrincipal).toHaveBeenCalledWith({ cookie: "abc" });
  });

  test("gives the anonymous principal without a cookie", async () => {
    get.mockReturnValue(undefined);
    resolvePrincipal.mockResolvedValue(anonymous);
    expect(await getPrincipal()).toBe(anonymous);
    expect(resolvePrincipal).toHaveBeenCalledWith({ cookie: undefined });
  });
});
