import type { ListEntriesOptions } from "@annex-hq/knowledge";
import {
  ENTRY_STATUSES,
  type EntryStatus,
  LIST_ORDERS,
  LIST_SORTS,
  type ListOrder,
  type ListSort,
} from "@annex-hq/knowledge/rules";

/** The not-verified switch keeps the entries not verified for more than this many days. */
export const NOT_VERIFIED_DAYS = 180;

/** The home page always asks for pages of this size. */
export const PAGE_SIZE = 100;

/** The search and filters of `/`, as its query string carries them. */
export type ListFilters = {
  q: string;
  status: EntryStatus | undefined;
  tag: string;
  notVerified: boolean;
  sort: ListSort | undefined;
  order: ListOrder | undefined;
};

export type SearchParams = Record<string, string | string[] | undefined>;

/** A value of `allowed`, else `undefined`: an invalid parameter is ignored, the others apply. */
function oneOf<T extends string>(allowed: readonly T[], value: unknown): T | undefined {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : undefined;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export function readListParams(params: SearchParams): ListFilters {
  return {
    q: text(params.q),
    status: oneOf(ENTRY_STATUSES, params.status),
    tag: text(params.tag),
    notVerified: params.notVerified === "1",
    sort: oneOf(LIST_SORTS, params.sort),
    order: oneOf(LIST_ORDERS, params.order),
  };
}

/** The address of `/` with these filters; blank ones are left out. */
export function listHref(filters: ListFilters): string {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.tag.trim()) params.set("tag", filters.tag);
  if (filters.notVerified) params.set("notVerified", "1");
  if (filters.sort) params.set("sort", filters.sort);
  if (filters.order) params.set("order", filters.order);
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

/** Status, tag and the not-verified switch: the filters counted on the mobile disclosure. */
export function activeFilterCount(filters: ListFilters): number {
  return [filters.status, filters.tag.trim(), filters.notVerified].filter(Boolean).length;
}

/** Whether the search or a filter narrows the list. */
export const isFiltered = (filters: ListFilters) =>
  filters.q.trim() !== "" || activeFilterCount(filters) > 0;

/** The `listEntries` options of the page of these filters starting at `offset`. */
export function listOptions(filters: ListFilters, offset: number): ListEntriesOptions {
  return {
    query: filters.q,
    status: filters.status,
    tag: filters.tag,
    notVerifiedSinceDays: filters.notVerified ? NOT_VERIFIED_DAYS : undefined,
    sort: filters.sort,
    order: filters.order,
    limit: PAGE_SIZE,
    offset,
  };
}

/** The words of a search, as the service splits them. */
export const searchWords = (q: string) => q.split(/\s+/).filter((word) => word !== "");
