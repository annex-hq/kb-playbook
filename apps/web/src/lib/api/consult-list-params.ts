import { ValidationError } from "@annex-hq/auth";
import type { ListEntriesOptions } from "@annex-hq/knowledge";
import { LIST_ORDERS, LIST_SORTS, SLUG_PATTERN, TAG_MAX_LENGTH } from "@annex-hq/knowledge/rules";
import { z } from "zod";
import { paginationQuery } from "./pagination.ts";

/** The not-verified switch keeps entries not verified for more than this many days. */
export const NOT_VERIFIED_DAYS = 180;

export const consultListQuery = paginationQuery.extend({
  q: z.string().optional().meta({ description: "Words to search (AND)." }),
  tag: z.string().optional().meta({ description: "One tag, matched exactly." }),
  notVerified: z
    .union([z.literal("1"), z.literal("true"), z.literal("TRUE")])
    .optional()
    .meta({ description: "When set, only entries not verified for more than 180 days." }),
  sort: z.enum(LIST_SORTS).optional().meta({ description: "Sort field." }),
  order: z.enum(LIST_ORDERS).optional().meta({ description: "Sort direction." }),
});

const clean = (text: string) => text.replaceAll("\0", "");

function extraInvalidFields(searchParams: URLSearchParams): string[] {
  const invalid: string[] = [];
  const q = searchParams.get("q");
  if (q?.includes("\0")) invalid.push("q");
  const tagRaw = searchParams.get("tag");
  if (tagRaw !== null && tagRaw !== "") {
    const tag = clean(tagRaw).trim().toLowerCase();
    if (tag.length > TAG_MAX_LENGTH || !SLUG_PATTERN.test(tag)) invalid.push("tag");
  }
  const notVerified = searchParams.get("notVerified");
  if (
    notVerified !== null &&
    notVerified !== "" &&
    notVerified !== "1" &&
    notVerified.toLowerCase() !== "true"
  ) {
    invalid.push("notVerified");
  }
  return invalid;
}

/** Parsed filters and pagination for `listEntries` on the consult index (`activeOnly` always true). */
export function parseConsultListOptions(searchParams: URLSearchParams): ListEntriesOptions {
  const fields = extraInvalidFields(searchParams);
  const raw = {
    limit: searchParams.get("limit") ?? undefined,
    offset: searchParams.get("offset") ?? undefined,
    q: searchParams.get("q") ?? undefined,
    tag: searchParams.get("tag") ?? undefined,
    notVerified: searchParams.get("notVerified") ?? undefined,
    sort: searchParams.get("sort") ?? undefined,
    order: searchParams.get("order") ?? undefined,
  };

  const parsed = consultListQuery.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const name = issue.path[0]?.toString();
      if (name) fields.push(name);
    }
  }

  if (fields.length > 0) {
    const unique = [...new Set(fields)];
    throw new ValidationError(`Invalid fields: ${unique.join(", ")}`, unique);
  }

  const data = parsed.data as z.output<typeof consultListQuery>;
  return {
    activeOnly: true,
    query: data.q,
    tag: data.tag,
    notVerifiedSinceDays: data.notVerified === undefined ? undefined : NOT_VERIFIED_DAYS,
    sort: data.sort,
    order: data.order,
    limit: data.limit,
    offset: data.offset,
  };
}
