import { ValidationError } from "@annex-hq/auth";
import {
  ENTRY_STATUSES,
  type EntryStatus,
  LIST_ORDERS,
  LIST_SORTS,
  type ListOrder,
  type ListSort,
} from "./rules.ts";

export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 200;

/** What a channel asks of `listEntries`: filters that combine with AND, an order, a page. */
export type ListEntriesOptions = {
  /** When true, only `active` entries are returned (visibility rules unchanged). */
  activeOnly?: boolean | undefined;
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
  activeOnly: boolean;
  words: string[];
  status: EntryStatus | undefined;
  tag: string | undefined;
  notVerifiedSinceDays: number | undefined;
  /** With no sort asked: `verifiedAt` under the not-verified filter, else `title`. */
  sort: ListSort | "verifiedAt";
  order: ListOrder;
  limit: number;
  offset: number;
};

type Field = "limit" | "offset" | "status" | "notVerifiedSinceDays" | "sort" | "order";

/** The text without NUL characters, which PostgreSQL refuses in any value. */
const clean = (text = "") => text.replaceAll("\0", "");

/**
 * `limit` (default 100, a larger value lowered to 200), `offset` (default 0), the filters and the
 * order; invalid values throw one `ValidationError` naming every invalid field, as the API does.
 */
export function parseListEntriesOptions(options: ListEntriesOptions = {}): ListEntriesQuery {
  const invalid: Field[] = [];

  /** An integer at least `minimum`, or the field is invalid. */
  const integer = (name: Field, value: number, minimum: number) => {
    if (!Number.isInteger(value) || value < minimum) invalid.push(name);
    return value;
  };
  /** `value` when absent or one of `allowed`, else the field is invalid. */
  const oneOf = <T extends string>(name: Field, allowed: readonly T[], value?: string) => {
    if (value !== undefined && !(allowed as readonly string[]).includes(value)) invalid.push(name);
    return value as T | undefined;
  };

  const limit = Math.min(integer("limit", options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const offset = integer("offset", options.offset ?? 0, 0);
  const status = oneOf("status", ENTRY_STATUSES, options.status);
  const notVerifiedSinceDays =
    options.notVerifiedSinceDays === undefined
      ? undefined
      : integer("notVerifiedSinceDays", options.notVerifiedSinceDays, 0);
  const sort = oneOf("sort", LIST_SORTS, options.sort);
  const order = oneOf("order", LIST_ORDERS, options.order);
  if (invalid.length > 0) {
    throw new ValidationError(`Invalid fields: ${invalid.join(", ")}`, invalid);
  }

  const activeOnly = options.activeOnly === true;

  return {
    activeOnly,
    words: clean(options.query)
      .split(/\s+/)
      .filter((word) => word !== ""),
    status,
    tag: clean(options.tag).trim().toLowerCase() || undefined,
    notVerifiedSinceDays,
    sort: sort ?? (notVerifiedSinceDays === undefined ? "title" : "verifiedAt"),
    order: order ?? "asc",
    limit,
    offset,
  };
}
