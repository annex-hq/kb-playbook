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

/** The resource does not exist, or the caller may not know that it does. Channels map it to 404. */
export class NotFoundError extends Error {
  override name = "NotFoundError";

  constructor(message = "Not found") {
    super(message);
  }
}

/**
 * The input breaks a rule of the service. Its message is safe to show; `fields` names the invalid
 * fields when they are known. The interface maps it to 400, the API to 422.
 */
export class ValidationError extends Error {
  override name = "ValidationError";

  constructor(
    message: string,
    readonly fields: readonly string[] = [],
  ) {
    super(message);
  }
}

/** A `ValidationError` for a value another account already has. */
export class TakenError extends ValidationError {}

/** Too many attempts. Channels map it to 429 with `Retry-After: retryAfterSeconds`. */
export class RateLimitedError extends Error {
  override name = "RateLimitedError";

  constructor(readonly retryAfterSeconds: number) {
    super("Too many attempts");
  }
}

/** Sign-in refused. One message for an unknown login, a wrong password and a deactivated member. */
export class InvalidCredentialsError extends AuthenticationError {
  override name = "InvalidCredentialsError";

  constructor() {
    super("Login or password is incorrect");
  }
}
