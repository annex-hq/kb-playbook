import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { findColourViolations } from "../../components/colours";

// The shared components are checked by components/colours.test.ts.
it.each([
  "page.tsx",
  "new-entry/page.tsx",
  "entries/EntryForm.tsx",
  "entries/[slug]/page.tsx",
  "entries/[slug]/not-found.tsx",
  "entries/[slug]/EntryToast.tsx",
  "entries/[slug]/EntryActions.tsx",
  "entries/[slug]/edit/page.tsx",
])("%s uses role tokens only", (name) => {
  expect(findColourViolations(readFileSync(join(import.meta.dirname, name), "utf8"))).toEqual([]);
});
