import { getDb, rateLimits } from "@annex-hq/database";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export type RateLimit = { key: string; max: number; windowSeconds: number };
export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

/**
 * A fixed-window rate limiter backed by the `rate_limits` table, so that every serverless
 * instance shares the same counters. A window starts at the first call of a key; every call
 * counts, refused ones included, until the window ends.
 */
export function createRateLimiter(
  db: PgDatabase<PgQueryResultHKT>,
  clock: () => Date = () => new Date(),
) {
  return async function limit({ key, max, windowSeconds }: RateLimit): Promise<RateLimitResult> {
    const now = clock();
    const expiredBefore = new Date(now.getTime() - windowSeconds * 1000).toISOString();
    const nowIso = now.toISOString();
    const expired = sql`${rateLimits.windowStartedAt} <= ${expiredBefore}::timestamptz`;

    const [row] = await db
      .insert(rateLimits)
      .values({ key, count: 1, windowStartedAt: now })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
          windowStartedAt: sql`case when ${expired} then ${nowIso}::timestamptz else ${rateLimits.windowStartedAt} end`,
        },
      })
      .returning();
    if (!row) throw new Error("rate_limits upsert returned no row");

    if (row.count <= max) return { allowed: true, retryAfterSeconds: 0 };
    const windowEnd = row.windowStartedAt.getTime() + windowSeconds * 1000;
    return { allowed: false, retryAfterSeconds: Math.ceil((windowEnd - now.getTime()) / 1000) };
  };
}

let applicationLimit: ReturnType<typeof createRateLimiter> | undefined;

/** Counts one call of `key` in the application database and says whether it is allowed. */
export function limit(options: RateLimit): Promise<RateLimitResult> {
  applicationLimit ??= createRateLimiter(getDb());
  return applicationLimit(options);
}
