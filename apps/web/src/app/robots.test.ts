import { describe, expect, it } from "vitest";
import { metadata } from "./layout";
import robots from "./robots";

describe("search-engine rules", () => {
  it("disallows every path for every crawler", () => {
    expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
  });

  it("sets noindex on every page through the root layout metadata", () => {
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });
});
