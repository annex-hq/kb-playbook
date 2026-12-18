import type { Entry } from "@annex-hq/knowledge";

/** What the entry form holds, as typed. */
export type EntryFormValues = {
  title: string;
  slug: string;
  summary: string;
  appliesWhen: string;
  rule: string;
  rationale: string;
  /** Comma-separated. */
  tags: string;
  notAppliesWhen: string;
  alternatives: string;
  body: string;
  status: string;
  private: boolean;
};

/** What the entry form shows: an error under each field in error and the values typed. */
export type EntryFormState = {
  errors: Partial<Record<keyof EntryFormValues, string>>;
  values: EntryFormValues;
  /** Why nothing was saved, when no field is in error; `failed`: the save threw. */
  refusal?: "not_found" | "changed" | "private_forbidden" | "failed";
};

/** The entry that the form edits. */
export type EditedEntry = {
  slug: string;
  values: EntryFormValues;
  /** `updatedAt` as read, in ISO 8601. */
  updatedAt: string;
  canMakePrivate: boolean;
};

/** A stored entry as the form holds it. */
export function entryFormValues(entry: Entry): EntryFormValues {
  return {
    title: entry.title,
    slug: entry.slug,
    summary: entry.summary,
    appliesWhen: entry.appliesWhen,
    rule: entry.rule,
    rationale: entry.rationale,
    tags: entry.tags.join(", "),
    notAppliesWhen: entry.notAppliesWhen ?? "",
    alternatives: entry.alternatives ?? "",
    body: entry.body ?? "",
    status: entry.status,
    private: entry.private,
  };
}

export const newEntryForm: EntryFormState = {
  errors: {},
  values: {
    title: "",
    slug: "",
    summary: "",
    appliesWhen: "",
    rule: "",
    rationale: "",
    tags: "",
    notAppliesWhen: "",
    alternatives: "",
    body: "",
    status: "draft",
    private: true,
  },
};
