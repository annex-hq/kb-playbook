import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

// Not `migrations.ts`: in a jsdom test, Vite turns its `new URL` into a web address.
const migrationsFolder = join(import.meta.dirname, "../migrations");

/**
 * An in-memory PGlite database with the real migration files applied.
 * `reset()` empties every table (the migration journal excepted) so that one database serves several tests.
 */
export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client);
  await migrate(db, { migrationsFolder });

  async function reset() {
    const { rows } = await client.query<{ name: string }>(
      "select quote_ident(tablename) as name from pg_tables where schemaname = 'public'",
    );
    if (rows.length > 0) {
      await db.execute(
        sql.raw(`truncate ${rows.map((row) => row.name).join(", ")} restart identity cascade`),
      );
    }
  }

  return { db, reset, close: () => client.close() };
}
