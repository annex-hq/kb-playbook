import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { findViolations } from "./check-process-env.mjs";

const roots = [];
function repoWith(path, source) {
  const root = mkdtempSync(join(tmpdir(), "process-env-"));
  roots.push(root);
  mkdirSync(join(root, "apps"));
  mkdirSync(join(root, "packages"));
  const file = join(root, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, source);
  return root;
}
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

test("process.env outside an env.ts file is reported as an error", () => {
  for (const [path, source] of [
    ["apps/web/src/lib/db.ts", "const url = process.env.DATABASE_URL;"],
    ["packages/knowledge/src/index.ts", "const { A } = process.env;"],
    ["apps/web/src/app/page.tsx", 'const v = process["env"].X;'],
  ]) {
    assert.equal(findViolations(repoWith(path, source)).length, 1, path);
  }
});

test("process.env in an env.ts file passes", () => {
  assert.deepEqual(findViolations(repoWith("apps/web/src/env.ts", "export const e = process.env;")), []);
  assert.deepEqual(findViolations(repoWith("packages/database/src/env.ts", "export const e = process.env;")), []);
});
