import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { findRanges } from "./check-versions.mjs";

const roots = [];
function repoWith(rootDeps, webDeps) {
  const root = mkdtempSync(join(tmpdir(), "versions-"));
  roots.push(root);
  mkdirSync(join(root, "apps", "web"), { recursive: true });
  mkdirSync(join(root, "packages"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ devDependencies: rootDeps }));
  writeFileSync(
    join(root, "apps", "web", "package.json"),
    JSON.stringify({ dependencies: webDeps }),
  );
  return root;
}
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

test("a ^ or ~ range in any package.json is reported", () => {
  const root = repoWith({ a: "^1.0.0" }, { b: "~2.0.0", c: "workspace:*" });
  assert.equal(findRanges(root).length, 2);
});

test("exact versions and workspace links pass", () => {
  const root = repoWith({ a: "1.0.0" }, { b: "2.0.0", c: "workspace:*" });
  assert.deepEqual(findRanges(root), []);
});
