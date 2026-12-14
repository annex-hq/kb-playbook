export {
  createFirstAdmin,
  createSession,
  resolvePrincipal,
  revokeSession,
  signInWithPassword,
} from "./default.ts";
export {
  AuthenticationError,
  ForbiddenError,
  InvalidCredentialsError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "./errors.ts";
export type {
  Credential,
  Member,
  MemberPrincipal,
  Principal,
  Profile,
  TokenScope,
} from "./principal.ts";
export { anonymous, requireMember } from "./principal.ts";
export type { RateLimit, RateLimitResult } from "./rate-limit.ts";
export { createRateLimiter, limit } from "./rate-limit.ts";
export type { Session } from "./service.ts";
export {
  ATTEMPT_LIMIT,
  createAuth,
  PASSWORD_MIN_LENGTH,
  SESSION_COOKIE_NAME,
  SESSION_LIFETIME_SECONDS,
  sessionCookie,
} from "./service.ts";
