import { createTestDb } from "@annex-hq/database/testing";
import { createRateLimiter } from "./rate-limit.ts";
import { createAuth } from "./service.ts";

/**
 * The authentication services on an in-memory PGlite database with the real migrations, its own
 * rate limiter and `setupSecret`. For the tests of channels (the interface, the API) that must not
 * reach the database themselves. `reset()` empties every table.
 */
export async function createTestAuth(options: { setupSecret?: string } = {}) {
  const { db, reset, close } = await createTestDb();
  const auth = createAuth({ db, limit: createRateLimiter(db), setupSecret: options.setupSecret });
  return { auth, reset, close };
}
