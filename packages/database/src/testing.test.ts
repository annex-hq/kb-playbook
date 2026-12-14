import { sql } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { createTestDb } from "./testing.ts";

const { db, reset, close } = await createTestDb();
afterAll(close);

async function appliedMigrations() {
  const { rows } = await db.execute(
    sql`select hash, created_at from drizzle.__drizzle_migrations order by id`,
  );
  return rows;
}

test("createTestDb returns a working database with the journal migrations applied", async () => {
  const { rows } = await db.execute(sql`select 1 as one`);
  expect(rows).toEqual([{ one: 1 }]);
  expect(await appliedMigrations()).toHaveLength(1);
});

test("reset empties the tables and keeps the migration journal", async () => {
  await db.execute(sql`create table scratch (id serial primary key, label text)`);
  await db.execute(sql`insert into scratch (label) values ('a'), ('b')`);

  await reset();

  const { rows } = await db.execute(sql`select count(*)::int as count from scratch`);
  expect(rows).toEqual([{ count: 0 }]);
  expect(await appliedMigrations()).toHaveLength(1);
});
