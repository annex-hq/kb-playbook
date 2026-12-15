import { z } from "zod";
import { parseOrThrow } from "./validation.ts";

export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 200;

/** The query of every list endpoint. A `limit` above `MAX_LIMIT` is capped, not refused. */
export const paginationQuery = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_LIMIT)
    .meta({ description: `Items per page, at most ${MAX_LIMIT} (a larger value is capped).` }),
  offset: z.coerce.number().int().min(0).default(0).meta({ description: "Items to skip." }),
});

export type Pagination = { limit: number; offset: number };

/** `limit` (default 100, capped at 200) and `offset` (default 0) of a request; invalid values throw a `ValidationError`. */
export function parsePagination(searchParams: URLSearchParams): Pagination {
  const { limit, offset } = parseOrThrow(paginationQuery, {
    limit: searchParams.get("limit") ?? undefined,
    offset: searchParams.get("offset") ?? undefined,
  });
  return { limit: Math.min(limit, MAX_LIMIT), offset };
}

/** The body of a list endpoint. */
export function paginated<T>(items: readonly T[], total: number, { limit, offset }: Pagination) {
  return { items, total, limit, offset };
}

/** The schema of a list endpoint's body, for the specification. */
export function paginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.int().min(0),
    limit: z.int(),
    offset: z.int(),
  });
}
