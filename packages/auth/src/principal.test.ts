import { describe, expect, it } from "vitest";
import { AuthenticationError, ForbiddenError } from "./errors.ts";
import { anonymous, type MemberPrincipal, requireMember } from "./principal.ts";

const member = { userId: "u1", displayName: "Ada", profile: "member" } as const;
const session: MemberPrincipal = {
  kind: "member",
  member,
  credential: { kind: "session", sessionHash: "hash" },
};

describe("requireMember", () => {
  it("returns the member of a member principal", () => {
    expect(requireMember(session)).toEqual(member);
  });

  it("throws AuthenticationError for an anonymous principal", () => {
    expect(() => requireMember(anonymous)).toThrow(AuthenticationError);
  });

  it("keeps the member and the impersonating admin of an impersonated principal", () => {
    const principal: MemberPrincipal = { ...session, impersonatorId: "admin-1" };
    expect(requireMember(principal)).toEqual(member);
    expect(principal.impersonatorId).toBe("admin-1");
  });

  it("carries the token kind and scope", () => {
    const principal: MemberPrincipal = {
      ...session,
      credential: { kind: "token", scope: "read_only" },
    };
    expect(principal.credential).toEqual({ kind: "token", scope: "read_only" });
  });
});

describe("errors", () => {
  it("are distinguishable by class", () => {
    expect(new AuthenticationError()).not.toBeInstanceOf(ForbiddenError);
    expect(new ForbiddenError()).not.toBeInstanceOf(AuthenticationError);
    expect(new ForbiddenError()).toBeInstanceOf(Error);
  });
});
