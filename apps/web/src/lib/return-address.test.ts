import { describe, expect, test } from "vitest";
import { safeReturnAddress } from "./return-address";

describe("safeReturnAddress", () => {
  test.each([
    ["/entries", "/entries"],
    ["/entries?tag=a&page=2", "/entries?tag=a&page=2"],
    ["/", "/"],
  ])("keeps the path %s", (value, expected) => {
    expect(safeReturnAddress(value)).toBe(expected);
  });

  test.each([
    ["an absolute URL", "https://evil.test"],
    ["a protocol-relative URL", "//evil.test"],
    ["a backslash trick", "/\\evil.test"],
    ["a backslash further in", "/a\\..\\evil.test"],
    ["a tab hiding a second slash", "/\t/evil.test"],
    ["a dot segment hiding a second slash", "/.//evil.test"],
    ["a parent segment hiding a second slash", "/a/..//evil.test"],
    ["a line break", "/a\nb"],
    ["a relative path", "entries"],
    ["a javascript URL", "javascript:alert(1)"],
    ["an empty string", ""],
    ["nothing", undefined],
    ["a non-string", ["/entries"]],
  ])("gives the home page for %s", (_name, value) => {
    expect(safeReturnAddress(value)).toBe("/");
  });
});
