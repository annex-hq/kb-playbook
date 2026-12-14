import { createTestDb } from "@annex-hq/database/testing";
import { afterAll, beforeEach, expect, test } from "vitest";
import { createRateLimiter } from "./rate-limit.ts";

const { db, reset, close } = await createTestDb();
afterAll(close);
beforeEach(reset);

let now = new Date("2026-01-01T00:00:00Z");
const limit = createRateLimiter(db, () => now);
const at = (seconds: number) => {
  now = new Date(new Date("2026-01-01T00:00:00Z").getTime() + seconds * 1000);
};
beforeEach(() => at(0));

const options = { key: "sign-in:a", max: 3, windowSeconds: 60 };

test("allows max calls in a window and refuses the next one with a retry delay", async () => {
  for (let i = 0; i < 3; i++)
    expect(await limit(options)).toEqual({ allowed: true, retryAfterSeconds: 0 });
  at(10);
  expect(await limit(options)).toEqual({ allowed: false, retryAfterSeconds: 50 });
  expect(await limit(options)).toEqual({ allowed: false, retryAfterSeconds: 50 });
});

test("allows again once the window has passed", async () => {
  for (let i = 0; i < 4; i++) await limit(options);
  at(59);
  expect((await limit(options)).allowed).toBe(false);
  at(60);
  expect(await limit(options)).toEqual({ allowed: true, retryAfterSeconds: 0 });
  for (let i = 0; i < 2; i++) expect((await limit(options)).allowed).toBe(true);
  expect((await limit(options)).allowed).toBe(false);
});

test("different keys do not interfere", async () => {
  for (let i = 0; i < 4; i++) await limit(options);
  expect((await limit(options)).allowed).toBe(false);
  expect((await limit({ ...options, key: "sign-in:b" })).allowed).toBe(true);
});

test("concurrent calls are counted without loss", async () => {
  const results = await Promise.all(Array.from({ length: 6 }, () => limit(options)));
  expect(results.filter((result) => result.allowed)).toHaveLength(3);
});
