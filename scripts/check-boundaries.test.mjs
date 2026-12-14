import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { findViolations } from "./check-boundaries.mjs";

const roots = [];
function repoWith(source) {
  const root = mkdtempSync(join(tmpdir(), "boundaries-"));
  roots.push(root);
  mkdirSync(join(root, "apps", "web", "src", "lib"), { recursive: true });
  writeFileSync(join(root, "apps", "web", "src", "lib", "file.ts"), source);
  return root;
}
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

test("apps/web importing @annex-hq/database is reported as an error", () => {
  for (const source of [
    'import { getDb } from "@annex-hq/database";',
    'import { x } from "@annex-hq/database/schema";',
    'const m = await import("@annex-hq/database");',
    'const m = require("@annex-hq/database");',
  ]) {
    assert.equal(findViolations(repoWith(source)).length, 1, source);
  }
});

test("apps/web importing @annex-hq/knowledge and @annex-hq/auth passes", () => {
  const root = repoWith(
    'import { a } from "@annex-hq/knowledge";\nimport { b } from "@annex-hq/auth";',
  );
  assert.deepEqual(findViolations(root), []);
});
