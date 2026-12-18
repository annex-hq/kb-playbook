import { ValidationError } from "@annex-hq/auth";
import { ENTRY_STATUSES, type EntryStatus } from "./rules.ts";

export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 200;

export const LIST_SORTS = ["title", "status", "updatedAt"] as const;
export type ListSort = (typeof LIST_SORTS)[number];
export const LIST_ORDERS = ["asc", "desc"] as const;
export type ListOrder = (typeof LIST_ORDERS)[number];

/** What a channel asks of `listEntries`: filters that combine with AND, an order, a page. */
export type ListEntriesOptions = {
  /** Words split on whitespace, each a case-insensitive substring of a searched field or a tag. */
  query?: string | undefined;
  status?: EntryStatus | undefined;
  /** One tag, matched exactly whatever its case. */
  tag?: string | undefined;
  /** Only entries whose `verifiedAt` is more than this many whole days old. */
  notVerifiedSinceDays?: number | undefined;
  sort?: ListSort | undefined;
  order?: ListOrder | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
};

/** The options of `listEntries` once parsed: blank filters dropped, defaults applied. */
export type ListEntriesQuery = {
  words: string[];
  status: EntryStatus | undefined;
  tag: string | undefined;
  notVerifiedSinceDays: number | undefined;
  /** `verifiedAt` with the not-verified filter and no sort or order asked, else `title` by default. */
  sort: ListSort | "verifiedAt";
  order: ListOrder;
  limit: number;
  offset: number;
};

type Field = "limit" | "offset" | "status" | "notVerifiedSinceDays" | "sort" | "order";

const invalid = (name: Field) => new ValidationError(`Invalid fields: ${name}`, [name]);

/** An integer at least `minimum`, or a `ValidationError` naming the field. */
function integerField(name: Field, value: number, minimum: number): number {
  if (!Number.isInteger(value) || value < minimum) throw invalid(name);
  return value;
}

/** `value` when absent or one of `allowed`, else a `ValidationError` naming the field. */
function oneOf<T extends string>(name: Field, allowed: readonly T[], value: string | undefined) {
  if (value !== undefined && !(allowed as readonly string[]).includes(value)) throw invalid(name);
  return value as T | undefined;
}

/**
 * `limit` (default 100, a larger value lowered to 200), `offset` (default 0), the filters and the
 * order; an invalid value throws a `ValidationError`, as the API list pagination does.
 */
export function parseListEntriesOptions(options: ListEntriesOptions = {}): ListEntriesQuery {
  const limit = Math.min(integerField("limit", options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const offset = integerField("offset", options.offset ?? 0, 0);
  const notVerifiedSinceDays =
    options.notVerifiedSinceDays === undefined
      ? undefined
      : integerField("notVerifiedSinceDays", options.notVerifiedSinceDays, 0);
  const sort = oneOf("sort", LIST_SORTS, options.sort);
  const order = oneOf("order", LIST_ORDERS, options.order);
  const tag = options.tag?.trim().toLowerCase();
  return {
    words: (options.query ?? "").split(/\s+/).filter((word) => word !== ""),
    status: oneOf("status", ENTRY_STATUSES, options.status),
    tag: tag || undefined,
    notVerifiedSinceDays,
    sort:
      sort ?? (notVerifiedSinceDays !== undefined && order === undefined ? "verifiedAt" : "title"),
    order: order ?? "asc",
    limit,
    offset,
  };
}
