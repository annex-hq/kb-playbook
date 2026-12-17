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
};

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
