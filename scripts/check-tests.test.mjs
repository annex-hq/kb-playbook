import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { findViolations } from "./check-tests.mjs";

const roots = [];
function repoWith({ config, source }) {
  const root = mkdtempSync(join(tmpdir(), "tests-"));
  roots.push(root);
  const pkg = join(root, "packages", "p");
  mkdirSync(join(pkg, "src"), { recursive: true });
  mkdirSync(join(root, "apps"));
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ scripts: { test: "vitest run" } }));
  if (config) writeFileSync(join(pkg, "vitest.config.ts"), config);
  writeFileSync(join(pkg, "src", "a.test.ts"), source);
  return root;
}
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

const goodConfig = "export default { test: { maxWorkers: 2 } };";

test("a package with maxWorkers: 2 and no .concurrent passes", () => {
  assert.deepEqual(
    findViolations(repoWith({ config: goodConfig, source: 'it("a", () => {});' })),
    [],
  );
});

test("a missing config or another maxWorkers value is reported", () => {
  assert.equal(findViolations(repoWith({ source: "" })).length, 1);
  assert.equal(
    findViolations(repoWith({ config: "export default { test: { maxWorkers: 4 } };", source: "" }))
      .length,
    1,
  );
});

test("it.concurrent in a test file is reported", () => {
  const root = repoWith({ config: goodConfig, source: 'it.concurrent("a", () => {});' });
  assert.equal(findViolations(root).length, 1);
});
