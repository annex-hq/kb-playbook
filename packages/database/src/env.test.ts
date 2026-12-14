import { expect, test } from "vitest";
import { validateEnv } from "./env.ts";

test("a Postgres URL is accepted", () => {
  const url = "postgres://user:secret@localhost:5432/kb";
  expect(validateEnv({ DATABASE_URL: url }).DATABASE_URL).toBe(url);
});

test("a missing or non-Postgres DATABASE_URL throws naming it, never its value", () => {
  expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  expect(() => validateEnv({ DATABASE_URL: "https://secret.example.com" })).toThrow(
    expect.objectContaining({ message: expect.not.stringContaining("secret.example.com") }),
  );
});
