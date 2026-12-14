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
  writeFileSync(join(root, ".env.example"), "DATABASE_URL=\nAPP_URL=\nSETUP_SECRET=\n");
  if (envLocal !== undefined) writeFileSync(join(root, ".env.local"), envLocal);
  return spawnSync("bash", [join(root, "scripts", "check-env")], { encoding: "utf8" });
}
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

const secret = `SETUP_SECRET=${"x".repeat(24)}\n`;
const valid = `DATABASE_URL=postgres://u:secret@localhost:5432/kb\nAPP_URL=http://localhost:3000\n${secret}`;

test("valid DATABASE_URL and APP_URL pass", () => {
  assert.equal(run(valid).status, 0);
  assert.equal(
    run(`DATABASE_URL="postgresql://u@h/db"\nAPP_URL="https://kb.example.com"\n${secret}`).status,
    0,
  );
});

test("values are read like dotenv does", () => {
  for (const file of [
    `export DATABASE_URL=postgres://u@h/db\nexport APP_URL=http://l\n${secret}`,
    `DATABASE_URL=postgres://u@h/db\r\nAPP_URL=http://l\r\n${secret}`,
    `DATABASE_URL=postgres://u@h/db   \nAPP_URL=http://l  \n${secret}`,
    `DATABASE_URL='postgres://u@h/db'\nAPP_URL='http://l'\n${secret}`,
    `DATABASE_URL="postgres://u@h/db" # note\nAPP_URL=http://l # note\n${secret}`,
    `DATABASE_URL = postgres://u@h/db\nAPP_URL = http://l\n${secret}`,
  ]) {
    assert.equal(run(file).status, 0, JSON.stringify(file));
  }
  assert.match(run(`DATABASE_URL=\nAPP_URL=http://l\n${secret}`).stderr, /DATABASE_URL is missing/);
});

test("a missing .env.local is reported", () => {
  const { status, stderr } = run(undefined);
  assert.equal(status, 1);
  assert.match(stderr, /\.env\.local is missing/);
});

test("a missing or invalid variable is reported by name, never by value", () => {
  const missing = run(`APP_URL=http://localhost:3000\n${secret}`);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /DATABASE_URL is missing/);
  assert.doesNotMatch(missing.stderr, /APP_URL/);

  const invalid = run(`DATABASE_URL=https://secret-host.example\nAPP_URL=not-a-url\n${secret}`);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /DATABASE_URL is invalid/);
  assert.match(invalid.stderr, /APP_URL is invalid/);
  assert.doesNotMatch(invalid.stderr, /secret-host|not-a-url/);
});

test("a missing or too short SETUP_SECRET is reported by name, never by value", () => {
  const base = "DATABASE_URL=postgres://u@h/db\nAPP_URL=http://l\n";
  const missing = run(base);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /SETUP_SECRET is missing/);

  const short = run(`${base}SETUP_SECRET=too-short-value\n`);
  assert.equal(short.status, 1);
  assert.match(short.stderr, /SETUP_SECRET is invalid/);
  assert.doesNotMatch(short.stderr, /too-short-value/);
});
