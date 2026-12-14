import { authCredentials, authEvents, authSessions, users } from "@annex-hq/database";
import { and, eq, gt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  hashPassword,
  newToken,
  safeEqual,
  sha256Hex,
  unknownLoginHash,
  verifyPassword,
} from "./crypto.ts";
import {
  ForbiddenError,
  InvalidCredentialsError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "./errors.ts";
import type { MemberPrincipal, Principal, Profile } from "./principal.ts";
import { anonymous, requireMember } from "./principal.ts";
import type { RateLimit, RateLimitResult } from "./rate-limit.ts";

/** Failed or not, an attempt counts: at most 5 per 15 minutes for one login and for the setup secret. */
export const ATTEMPT_LIMIT = { max: 5, windowSeconds: 15 * 60 };
/** A session lasts 7 days. */
export const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_COOKIE_NAME = "session";
export const PASSWORD_MIN_LENGTH = 12;
export const DISPLAY_NAME_MAX_LENGTH = 60;
const LOGIN_PATTERN = /^[a-z0-9._-]{3,40}$/;

export type Session = { token: string; expiresAt: Date };

type Dependencies = {
  db: PgDatabase<PgQueryResultHKT>;
  limit: (options: RateLimit) => Promise<RateLimitResult>;
  /** The `SETUP_SECRET` of the deployment; without one the first account cannot be created. */
  setupSecret: string | undefined;
  clock?: () => Date;
};

/** Attributes of the session cookie. `secure` follows the deployment: true in production. */
export function sessionCookie(session: Session, options: { production: boolean }) {
  return {
    name: SESSION_COOKIE_NAME,
    value: session.token,
    httpOnly: true,
    secure: options.production,
    sameSite: "lax" as const,
    path: "/",
    expires: session.expiresAt,
  };
}

function constraintOf(error: unknown): string | undefined {
  for (let current = error; current instanceof Error; current = current.cause) {
    const { code, constraint } = current as { code?: string; constraint?: string };
    if (code === "23505") return constraint;
  }
  return undefined;
}

export function createAuth({ db, limit, setupSecret, clock = () => new Date() }: Dependencies) {
  async function record(kind: string, userId?: string) {
    await db.insert(authEvents).values({ kind, userId, createdAt: clock() });
  }

  async function attempt(key: string) {
    const result = await limit({ key, ...ATTEMPT_LIMIT });
    if (!result.allowed) throw new RateLimitedError(result.retryAfterSeconds);
  }

  async function openSession(userId: string): Promise<Session> {
    const token = newToken();
    const now = clock();
    const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_SECONDS * 1000);
    await db
      .insert(authSessions)
      .values({ tokenHash: sha256Hex(token), userId, expiresAt, createdAt: now });
    return { token, expiresAt };
  }

  /**
   * Creates the first account, an `admin`. Answers only while no account exists. The secret check counts
   * as an attempt of the rate limiter; a wrong secret creates nothing.
   */
  async function createFirstAdmin(
    _principal: Principal,
    input: { setupSecret: string; login: string; displayName: string; password: string },
  ): Promise<{ userId: string }> {
    const [existing] = await db.select({ id: users.id }).from(users).limit(1);
    if (existing) throw new NotFoundError();
    await attempt("setup-secret");

    if (setupSecret === undefined || !safeEqual(input.setupSecret, setupSecret)) {
      await record("setup_secret_rejected");
      throw new ForbiddenError("Setup secret is incorrect");
    }

    const login = validateLogin(input.login);
    const displayName = validateDisplayName(input.displayName);
    const passwordHash = await hashPassword(validatePassword(input.password));

    try {
      const userId = await db.transaction(async (tx) => {
        // Two concurrent calls must not both create "the first" account.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('create-first-admin'))`);
        const [already] = await tx.select({ id: users.id }).from(users).limit(1);
        if (already) throw new NotFoundError();
        const [user] = await tx
          .insert(users)
          .values({ displayName, profile: "admin", createdAt: clock() })
          .returning({ id: users.id });
        if (!user) throw new Error("users insert returned no row");
        await tx.insert(authCredentials).values({ userId: user.id, login, passwordHash });
        await tx
          .insert(authEvents)
          .values({ kind: "first_admin_created", userId: user.id, createdAt: clock() });
        return user.id;
      });
      return { userId };
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }

  /** Verifies the password and opens a session. One error for every reason of refusal. */
  async function signInWithPassword(
    _principal: Principal,
    input: { login: string; password: string },
  ): Promise<Session> {
    const login = input.login.trim().toLowerCase();
    await attempt(`sign-in:${login.slice(0, 80)}`);

    const [row] = await db
      .select({
        userId: authCredentials.userId,
        passwordHash: authCredentials.passwordHash,
        active: users.active,
      })
      .from(authCredentials)
      .innerJoin(users, eq(users.id, authCredentials.userId))
      .where(eq(authCredentials.login, login));

    // Always one argon2 verification, so that the response time does not tell which case it was.
    const passwordMatches = await verifyPassword(
      row?.passwordHash ?? unknownLoginHash,
      input.password,
    );
    if (!row || !passwordMatches || !row.active) {
      await record("sign_in_failed", row?.userId);
      throw new InvalidCredentialsError();
    }
    await record("signed_in", row.userId);
    return openSession(row.userId);
  }

  /** Opens a session for `userId`: an admin for anyone, a member for themselves. */
  async function createSession(principal: Principal, input: { userId: string }): Promise<Session> {
    const member = requireMember(principal);
    if (member.userId !== input.userId && member.profile !== "admin") throw new ForbiddenError();
    const [target] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, input.userId), eq(users.active, true)));
    if (!target) throw new NotFoundError();
    return openSession(input.userId);
  }

  /** Ends the session of `token`, which must belong to the caller. */
  async function revokeSession(principal: Principal, input: { token: string }): Promise<void> {
    const member = requireMember(principal);
    const revoked = await db
      .delete(authSessions)
      .where(
        and(
          eq(authSessions.tokenHash, sha256Hex(input.token)),
          eq(authSessions.userId, member.userId),
        ),
      )
      .returning({ tokenHash: authSessions.tokenHash });
    if (revoked.length > 0) await record("signed_out", member.userId);
  }

  /** The member of a valid session cookie; anonymous for an unknown, expired or revoked session or a deactivated member. */
  async function resolvePrincipal(input: { cookie: string | undefined }): Promise<Principal> {
    if (!input.cookie) return anonymous;
    const [row] = await db
      .select({ userId: users.id, displayName: users.displayName, profile: users.profile })
      .from(authSessions)
      .innerJoin(users, eq(users.id, authSessions.userId))
      .where(
        and(
          eq(authSessions.tokenHash, sha256Hex(input.cookie)),
          gt(authSessions.expiresAt, clock()),
          eq(users.active, true),
        ),
      );
    if (!row) return anonymous;
    const principal: MemberPrincipal = {
      kind: "member",
      member: { userId: row.userId, displayName: row.displayName, profile: row.profile as Profile },
      credential: { kind: "session" },
    };
    return principal;
  }

  return { createFirstAdmin, signInWithPassword, createSession, revokeSession, resolvePrincipal };
}

function validateLogin(value: string): string {
  if (!LOGIN_PATTERN.test(value)) {
    throw new ValidationError(
      "Login must be 3 to 40 characters among lowercase letters, digits, '.', '_' and '-'",
    );
  }
  return value;
}

function validateDisplayName(value: string): string {
  const name = value.trim();
  // Code points, as the SQL `char_length` counts them.
  const length = [...name].length;
  if (length < 1 || length > DISPLAY_NAME_MAX_LENGTH) {
    throw new ValidationError(`Display name must be 1 to ${DISPLAY_NAME_MAX_LENGTH} characters`);
  }
  return name;
}

function validatePassword(value: string): string {
  if (value.length < PASSWORD_MIN_LENGTH) {
    throw new ValidationError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
  }
  return value;
}

function mapUniqueViolation(error: unknown): unknown {
  switch (constraintOf(error)) {
    case "users_display_name_unique":
      return new ValidationError("Display name is already taken");
    case "auth_credentials_login_key":
      return new ValidationError("Login is already taken");
    default:
      return error;
  }
}
