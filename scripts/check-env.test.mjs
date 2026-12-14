import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const roots = [];
function run(envLocal) {
  const root = mkdtempSync(join(tmpdir(), "check-env-"));
  roots.push(root);
  mkdirSync(join(root, "scripts"));
  copyFileSync(new URL("./check-env", import.meta.url), join(root, "scripts", "check-env"));
  writeFileSync(join(root, ".env.example"), "DATABASE_URL=\nAPP_URL=\n");
  if (envLocal !== undefined) writeFileSync(join(root, ".env.local"), envLocal);
  return spawnSync("bash", [join(root, "scripts", "check-env")], { encoding: "utf8" });
}
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

const valid = "DATABASE_URL=postgres://u:secret@localhost:5432/kb\nAPP_URL=http://localhost:3000\n";

test("valid DATABASE_URL and APP_URL pass", () => {
  assert.equal(run(valid).status, 0);
  assert.equal(
    run('DATABASE_URL="postgresql://u@h/db"\nAPP_URL="https://kb.example.com"\n').status,
    0,
  );
});

test("values are read like dotenv does", () => {
  for (const file of [
    "export DATABASE_URL=postgres://u@h/db\nexport APP_URL=http://l\n",
    "DATABASE_URL=postgres://u@h/db\r\nAPP_URL=http://l\r\n",
    "DATABASE_URL=postgres://u@h/db   \nAPP_URL=http://l  \n",
    "DATABASE_URL='postgres://u@h/db'\nAPP_URL='http://l'\n",
    'DATABASE_URL="postgres://u@h/db" # note\nAPP_URL=http://l # note\n',
    "DATABASE_URL = postgres://u@h/db\nAPP_URL = http://l\n",
  ]) {
    assert.equal(run(file).status, 0, JSON.stringify(file));
  }
  assert.match(run("DATABASE_URL=\nAPP_URL=http://l\n").stderr, /DATABASE_URL is missing/);
});

test("a missing .env.local is reported", () => {
  const { status, stderr } = run(undefined);
  assert.equal(status, 1);
  assert.match(stderr, /\.env\.local is missing/);
});

test("a missing or invalid variable is reported by name, never by value", () => {
  const missing = run("APP_URL=http://localhost:3000\n");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /DATABASE_URL is missing/);
  assert.doesNotMatch(missing.stderr, /APP_URL/);

  const invalid = run("DATABASE_URL=https://secret-host.example\nAPP_URL=not-a-url\n");
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /DATABASE_URL is invalid/);
  assert.match(invalid.stderr, /APP_URL is invalid/);
  assert.doesNotMatch(invalid.stderr, /secret-host|not-a-url/);
});
