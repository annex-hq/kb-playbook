/**
 * The input rules of an entry that the services and the forms share. Pure: it imports nothing, so
 * that a client component can load it (`@annex-hq/knowledge/rules`).
 */

/** Maximum number of characters of each limited text field. */
export const ENTRY_LIMITS = {
  slug: 120,
  title: 200,
  summary: 300,
  appliesWhen: 500,
  notAppliesWhen: 500,
  rule: 5_000,
  rationale: 5_000,
  alternatives: 5_000,
  body: 20_000,
} as const;

export const TAGS_MAX_COUNT = 10;
export const TAG_MAX_LENGTH = 40;

export const ENTRY_STATUSES = ["draft", "active", "deprecated"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

/** The orders `listEntries` sorts by, and their directions. */
export const LIST_SORTS = ["title", "status", "updatedAt"] as const;
export type ListSort = (typeof LIST_SORTS)[number];
export const LIST_ORDERS = ["asc", "desc"] as const;
export type ListOrder = (typeof LIST_ORDERS)[number];

/** Lowercase letters, digits and single hyphens, none at either end: a slug, and a tag. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Line breaks as LF, the form in which texts are stored. */
export const toLineFeeds = (text: string) => text.replace(/\r\n?/g, "\n");

/** Characters as the limits count them: code points, a line break being one. */
export const countCharacters = (text: string) => [...toLineFeeds(text)].length;

const TRANSLITERATIONS: Record<string, string> = { đ: "d", œ: "oe", æ: "ae", ß: "ss" };

/** The slug derived from a title; empty when the title holds nothing a slug can keep. */
export function slugify(title: string): string {
  const trimHyphens = (value: string) => value.replace(/^-+|-+$/g, "");
  const slug = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[đœæß]/g, (letter) => TRANSLITERATIONS[letter] ?? letter)
    .replace(/[^a-z0-9]+/g, "-");
  return trimHyphens(trimHyphens(slug).slice(0, ENTRY_LIMITS.slug));
}
