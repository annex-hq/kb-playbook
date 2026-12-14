import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidSubject } from "./check-commit-msg.mjs";

test("Conventional Commits subjects pass", () => {
  for (const m of ["feat: add entries", "fix(auth): handle expiry", "feat!: break api\n\nbody"]) {
    assert.equal(isValidSubject(m), true, m);
  }
});

test("other subjects are rejected", () => {
  for (const m of ["add entries", "Feat: x", "feat:x", "feat: ", "wip", ""]) {
    assert.equal(isValidSubject(m), false, m);
  }
});

test("generated merge and revert subjects pass", () => {
  assert.equal(isValidSubject("Merge pull request #1 from a/b"), true);
  assert.equal(isValidSubject('Revert "feat: x"'), true);
});
