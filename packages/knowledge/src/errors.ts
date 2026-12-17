import { ValidationError } from "@annex-hq/auth";

/** Why a write was refused as a conflict: the slug is used by another entry, or the entry changed since it was read. */
export type ConflictCode = "slug_taken" | "entry_changed";

/** The write conflicts with the current state. Its message is safe to show. Channels map it to 409. */
export class ConflictError extends Error {
  override name = "ConflictError";

  constructor(
    readonly code: ConflictCode,
    message: string,
  ) {
    super(message);
  }
}

/** The rule a field breaks. */
export type Problem = "required" | "too_long" | "invalid" | "too_many";

/** A `ValidationError` that says which rule each invalid field breaks, for channels to word it. */
export class EntryValidationError extends ValidationError {
  constructor(readonly problems: Readonly<Record<string, Problem>>) {
    super(
      `Invalid fields: ${Object.entries(problems)
        .map(([field, problem]) => `${field} (${problem})`)
        .join(", ")}`,
      Object.keys(problems),
    );
  }
}
