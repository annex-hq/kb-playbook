import { expect, test } from "vitest";
import { getDb } from "./client.ts";

// The "test" script of package.json provides a valid DATABASE_URL; no connection is opened.
test("getDb creates the database once and shares it", () => {
  expect(getDb()).toBe(getDb());
});
