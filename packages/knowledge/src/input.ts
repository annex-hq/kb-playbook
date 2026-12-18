import { EntryValidationError, type Problem } from "./errors.ts";
import {
  countCharacters,
  ENTRY_LIMITS,
  ENTRY_STATUSES,
  type EntryStatus,
  SLUG_PATTERN,
  slugify,
  TAG_MAX_LENGTH,
  TAGS_MAX_COUNT,
  toLineFeeds,
} from "./rules.ts";

/** What a channel submits to create an entry. */
export type EntryInput = {
  /** Empty or absent: derived from the title. */
  slug?: string | null | undefined;
  title: string;
  summary: string;
  tags?: readonly string[] | undefined;
  appliesWhen: string;
  notAppliesWhen?: string | null | undefined;
  rule: string;
  rationale: string;
  alternatives?: string | null | undefined;
  body?: string | null | undefined;
  /** `true` when absent. */
  private?: boolean | undefined;
  /** `draft` when absent. */
  status?: string | undefined;
};

/**
 * What a channel submits to update an entry: the whole entry except its slug, which never changes.
 * `private` and `status` have no default here, so that leaving one out cannot change it.
 */
export type UpdateEntryInput = Omit<EntryInput, "slug" | "private" | "status"> & {
  private: boolean;
  status: string;
  /** `updatedAt` of the entry as last read. */
  expectedUpdatedAt: Date;
};

/**
 * The values to store for `input`: required texts trimmed, blank optional texts as `null`, line
 * breaks as LF. Throws `EntryValidationError` naming every invalid field.
 */
export function parseEntry(input: EntryInput) {
  const problems: Record<string, Problem> = {};

  function limited(field: keyof typeof ENTRY_LIMITS, value: string) {
    if (countCharacters(value) > ENTRY_LIMITS[field]) problems[field] = "too_long";
    return value;
  }

  function required(field: keyof typeof ENTRY_LIMITS, value: string) {
    const text = toLineFeeds(value).trim();
    if (text === "") problems[field] = "required";
    return limited(field, text);
  }

  function optional(field: keyof typeof ENTRY_LIMITS, value: string | null | undefined) {
    if (!value?.trim()) return null;
    return limited(field, toLineFeeds(value));
  }

  const title = required("title", input.title);

  const givenSlug = input.slug?.trim() ?? "";
  const slug = required("slug", givenSlug || slugify(title));
  if (slug !== "" && !SLUG_PATTERN.test(slug)) problems.slug = "invalid";

  const tags = [
    ...new Set((input.tags ?? []).map((tag) => tag.trim().toLowerCase()).filter(Boolean)),
  ];
  if (tags.some((tag) => tag.length > TAG_MAX_LENGTH || !SLUG_PATTERN.test(tag))) {
    problems.tags = "invalid";
  } else if (tags.length > TAGS_MAX_COUNT) {
    problems.tags = "too_many";
  }

  const status = (input.status ?? "draft") as EntryStatus;
  if (!ENTRY_STATUSES.includes(status)) problems.status = "invalid";

  const values = {
    slug,
    title,
    summary: required("summary", input.summary),
    tags,
    appliesWhen: required("appliesWhen", input.appliesWhen),
    notAppliesWhen: optional("notAppliesWhen", input.notAppliesWhen),
    rule: required("rule", input.rule),
    rationale: required("rationale", input.rationale),
    alternatives: optional("alternatives", input.alternatives),
    body: optional("body", input.body),
    private: input.private ?? true,
    status,
  };
  if (Object.keys(problems).length > 0) throw new EntryValidationError(problems);
  return values;
}
