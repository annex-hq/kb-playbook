import { anonymous, type Principal } from "@annex-hq/auth";
import { describe, expect, test } from "vitest";
import { guardRedirect } from "./guard";

const member: Principal = {
  kind: "member",
  member: { userId: "u1", displayName: "Ada", profile: "member" },
  credential: { kind: "session", sessionHash: "unused" },
};

describe("guardRedirect", () => {
  test("sends an anonymous request to sign-in with its own path as return address", () => {
    expect(guardRedirect(anonymous, { pathname: "/entries", search: "?tag=a" })).toBe(
      "/sign-in?next=%2Fentries%3Ftag%3Da",
    );
    expect(guardRedirect(anonymous, { pathname: "/", search: "" })).toBe("/sign-in?next=%2F");
  });

  test.each(["/setup", "/sign-in"])("lets an anonymous request reach %s", (pathname) => {
    expect(guardRedirect(anonymous, { pathname, search: "" })).toBeNull();
  });

  test.each(["/invitation/abc_DEF-123", "/invitation/not%20a%20token"])(
    "lets an anonymous request reach %s",
    (pathname) => {
      expect(guardRedirect(anonymous, { pathname, search: "" })).toBeNull();
    },
  );

  test.each(["/invitation", "/invitation/", "/invitation/a/b", "/invitations/a"])(
    "keeps %s closed",
    (pathname) => {
      expect(guardRedirect(anonymous, { pathname, search: "" })).not.toBeNull();
    },
  );

  test("lets a member through everywhere", () => {
    expect(guardRedirect(member, { pathname: "/entries", search: "" })).toBeNull();
  });

  test("does not treat a look-alike path as public", () => {
    expect(guardRedirect(anonymous, { pathname: "/setup/extra", search: "" })).not.toBeNull();
    expect(guardRedirect(anonymous, { pathname: "/sign-in-admin", search: "" })).not.toBeNull();
  });
});
