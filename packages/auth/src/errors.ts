/** The caller is not authenticated. Channels map it to 401. */
export class AuthenticationError extends Error {
  override name = "AuthenticationError";

  constructor(message = "Authentication required") {
    super(message);
  }
}

/** The caller is authenticated but lacks the right for the operation. Channels map it to 403. */
export class ForbiddenError extends Error {
  override name = "ForbiddenError";

  constructor(message = "Forbidden") {
    super(message);
  }
}
