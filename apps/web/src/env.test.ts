import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const valid = {
  DATABASE_URL: "postgres://user:secret@localhost:5432/kb",
  APP_URL: "https://kb.example.com",
};

// env.ts validates the environment when imported: the "test" script of package.json provides a valid one.
const { server, validateEnv } = await import("./env.ts");

const root = new URL("../../../", import.meta.url);
const names = Object.keys(server).sort();

test("valid variables produce a typed object", () => {
  const env = validateEnv(valid);
  assert.equal(env.DATABASE_URL, valid.DATABASE_URL);
  assert.equal(env.APP_URL, valid.APP_URL);
});

test("a missing DATABASE_URL throws naming it", () => {
  assert.throws(() => validateEnv({ APP_URL: valid.APP_URL }), /DATABASE_URL/);
  assert.throws(() => validateEnv({ ...valid, DATABASE_URL: "" }), /DATABASE_URL/);
});

test("an APP_URL that is not a URL throws naming it, and never prints the value", () => {
  assert.throws(
    () => validateEnv({ ...valid, APP_URL: "not-a-url" }),
    (error: Error) => /APP_URL/.test(error.message) && !error.message.includes("not-a-url"),
  );
});

test("a DATABASE_URL that is not a Postgres URL throws naming it", () => {
  assert.throws(
    () => validateEnv({ ...valid, DATABASE_URL: "https://example.com" }),
    /DATABASE_URL/,
  );
});

test(".env.example lists exactly the declared variables", () => {
  const listed = readFileSync(new URL(".env.example", root), "utf8")
    .split("\n")
    .flatMap((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1] ?? [])
    .sort();
  assert.deepEqual(listed, names);
});

test("turbo.json declares every variable read at build time", () => {
  const turbo = JSON.parse(readFileSync(new URL("turbo.json", root), "utf8"));
  assert.deepEqual([...turbo.tasks.build.env].sort(), names);
});
