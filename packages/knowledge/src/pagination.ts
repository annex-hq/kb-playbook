import { ValidationError } from "@annex-hq/auth";

export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 200;

export type ListEntriesOptions = { limit?: number; offset?: number };

/** An integer at least `minimum`, or a `ValidationError` naming the field. */
function integerField(name: "limit" | "offset", value: number, minimum: number): number {
  if (!Number.isInteger(value) || value < minimum) {
    throw new ValidationError(`Invalid fields: ${name}`, [name]);
  }
  return value;
}

/**
 * `limit` (default 100, a larger value lowered to 200) and `offset` (default 0); invalid values
 * throw a `ValidationError`, as the API list pagination does.
 */
export function parseListPagination(options: ListEntriesOptions = {}) {
  const limit = Math.min(integerField("limit", options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const offset = integerField("offset", options.offset ?? 0, 0);
  return { limit, offset };
}
