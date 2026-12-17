import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { getDb } from "./client.ts";

const client = new PGlite();
const server = new PGLiteSocketServer({
  db: client,
  host: "127.0.0.1",
  port: 0,
  maxConnections: 5,
});

beforeAll(async () => {
  await server.start();
  vi.stubEnv(
    "DATABASE_URL",
    `postgres://postgres@${server.getServerConn()}/postgres?sslmode=disable`,
  );
});
afterAll(async () => {
  await getDb().$client.end();
  await server.stop();
  await client.close();
});

test("getDb creates the database once and shares it", () => {
  expect(getDb()).toBe(getDb());
});

test("getDb queries a plain Postgres over TCP, in a transaction too", async () => {
  const { rows } = await getDb().transaction((tx) => tx.execute(sql`select 1 as one`));
  expect(rows).toEqual([{ one: 1 }]);
});
