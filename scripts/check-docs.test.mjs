import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { findMissing } from "./check-docs.mjs";

const roots = [];
function repoWith(files, index) {
  const root = mkdtempSync(join(tmpdir(), "docs-"));
  roots.push(root);
  mkdirSync(join(root, "docs"));
  for (const f of files) writeFileSync(join(root, "docs", f), "# doc\n");
  writeFileSync(join(root, "docs", "README.md"), index);
  return root;
}
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

test("a docs/*.md file absent from the index is reported", () => {
  const root = repoWith(["architecture.md", "x.md"], "- [architecture](architecture.md): layers\n");
  assert.deepEqual(findMissing(root), ["x.md"]);
});

test("a complete index passes", () => {
  const root = repoWith(["architecture.md"], "- [architecture](architecture.md): layers\n");
  assert.deepEqual(findMissing(root), []);
});
