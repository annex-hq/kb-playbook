import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { afterAll, beforeAll, expect, test } from "vitest";
import { migrate } from "./migrate.ts";

const client = new PGlite();
const server = new PGLiteSocketServer({
  db: client,
  host: "127.0.0.1",
  port: 0,
  maxConnections: 5,
});
let url: string;

beforeAll(async () => {
  await server.start();
  url = `postgres://postgres@${server.getServerConn()}/postgres?sslmode=disable`;
});
afterAll(async () => {
  await server.stop();
  await client.close();
});

async function journal() {
  const { rows } = await client.query(
    "select hash, created_at from drizzle.__drizzle_migrations order by id",
  );
  return rows;
}

test("migrate applies the empty migration to a fresh database and records it", async () => {
  await migrate(url);
  expect(await journal()).toHaveLength(1);
});

test("running migrate again applies nothing more", async () => {
  const before = await journal();
  await migrate(url);
  expect(await journal()).toEqual(before);
});
