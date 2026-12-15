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
