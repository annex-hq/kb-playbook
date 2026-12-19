/** What a channel asks of `getEntry`. */
export type GetEntryOptions = {
  /** When true, draft and deprecated entries behave like missing or hidden. */
  activeOnly?: boolean | undefined;
};
