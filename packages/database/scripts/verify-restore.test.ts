import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestDb } from "../src/testing.ts";
import { verify } from "./verify-restore.ts";

let testDb: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  testDb = await createTestDb();
});

afterAll(async () => {
  await testDb.close();
});

test("a database migrated by the repository passes", async () => {
  expect(await verify(testDb.db)).toEqual([]);
});

test("a database with a missing migration fails", async () => {
  const { db } = await createTestDb();
  await db.execute(
    sql`delete from drizzle.__drizzle_migrations where id = (select max(id) from drizzle.__drizzle_migrations)`,
  );
  const problems = await verify(db);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatch(/journal differs/);
});
