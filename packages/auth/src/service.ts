import {
  authCredentials,
  authEvents,
  authInvitations,
  authSessions,
  authTokens,
  users,
} from "@annex-hq/database";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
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
  AuthenticationError,
  ForbiddenError,
  InvalidCredentialsError,
  NotFoundError,
  RateLimitedError,
  TakenError,
  ValidationError,
} from "./errors.ts";
import { createInvitations, invalidInvitation, pendingInvitationOf } from "./invitations.ts";
import { createMembers, lockAccounts, lockPassword } from "./members.ts";
import type { MemberPrincipal, Principal, Profile } from "./principal.ts";
import { anonymous, requireMember, requireSession } from "./principal.ts";
import type { RateLimit, RateLimitResult } from "./rate-limit.ts";
import { createSettings } from "./settings.ts";
import { bearerToken, createTokens } from "./tokens.ts";

/** Failed or not, an attempt counts: at most 5 per 15 minutes for one login and for the setup secret. */
export const ATTEMPT_LIMIT = { max: 5, windowSeconds: 15 * 60 };
/** Failed bearer attempts: at most 10 per 15 minutes for one client. Valid tokens are not counted. */
export const BEARER_FAILURE_LIMIT = { max: 10, windowSeconds: 15 * 60 };
/** A session lasts 7 days. */
export const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_COOKIE_NAME = "session";
export const PASSWORD_MIN_LENGTH = 12;
export const DISPLAY_NAME_MAX_LENGTH = 60;
const LOGIN_PATTERN = /^[a-z0-9._-]{3,40}$/;

/** Where a request comes from: `interface` uses the session cookie, `api` and `mcp` only a bearer token. */
export type Surface = "interface" | "api" | "mcp";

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

  /** `on` is the transaction the session belongs to, if any. */
  async function openSession(
    userId: string,
    on: PgDatabase<PgQueryResultHKT> = db,
  ): Promise<Session> {
    const token = newToken();
    const now = clock();
    const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_SECONDS * 1000);
    await on
      .insert(authSessions)
      .values({ tokenHash: sha256Hex(token), userId, expiresAt, createdAt: now });
    return { token, expiresAt };
  }

  /** Whether the first account can still be created: true while no account exists. */
  async function setupIsOpen(_principal: Principal): Promise<boolean> {
    const [existing] = await db.select({ id: users.id }).from(users).limit(1);
    return existing === undefined;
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
        await lockAccounts(tx);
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
    if (row && passwordMatches && row.active) {
      const session = await db.transaction(async (tx) => {
        // A change committed during the verification makes the verified password a replaced one.
        if ((await lockPassword(tx, row.userId)) !== row.passwordHash) return undefined;
        await tx
          .insert(authEvents)
          .values({ kind: "signed_in", userId: row.userId, createdAt: clock() });
        return openSession(row.userId, tx);
      });
      if (session) return session;
    }
    await record("sign_in_failed", row?.userId);
    throw new InvalidCredentialsError();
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

  const tokens = createTokens({ db, clock });

  async function resolveCookie(cookie: string): Promise<Principal> {
    const sessionHash = sha256Hex(cookie);
    const [row] = await db
      .select({ userId: users.id, displayName: users.displayName, profile: users.profile })
      .from(authSessions)
      .innerJoin(users, eq(users.id, authSessions.userId))
      .where(
        and(
          eq(authSessions.tokenHash, sessionHash),
          gt(authSessions.expiresAt, clock()),
          eq(users.active, true),
        ),
      );
    if (!row) return anonymous;
    const principal: MemberPrincipal = {
      kind: "member",
      member: { userId: row.userId, displayName: row.displayName, profile: row.profile as Profile },
      credential: { kind: "session", sessionHash },
    };
    return principal;
  }

  /**
   * The principal of a request. When an `Authorization` header is supplied only it counts and the
   * cookie is ignored: a valid bearer gives its owner with the token scope, anything else gives
   * anonymous. Every failed bearer counts against `clientKey` and, past `BEARER_FAILURE_LIMIT`,
   * throws `RateLimitedError`. Without a bearer, the cookie gives the session member or anonymous.
   */
  async function resolvePrincipal(input: {
    cookie?: string | undefined;
    authorization?: string | undefined;
    /** Identifies the client for the rate limit of failed bearers, e.g. its IP address. */
    clientKey?: string | undefined;
  }): Promise<Principal> {
    if (input.authorization !== undefined) {
      const token = bearerToken(input.authorization);
      const principal = token === undefined ? undefined : await tokens.resolveToken(token);
      if (principal) return principal;
      const result = await limit({
        key: `bearer:${(input.clientKey ?? "unknown").slice(0, 80)}`,
        ...BEARER_FAILURE_LIMIT,
      });
      if (!result.allowed) throw new RateLimitedError(result.retryAfterSeconds);
      return anonymous;
    }
    return input.cookie ? resolveCookie(input.cookie) : anonymous;
  }

  /**
   * The member of a request, or `AuthenticationError`. On `api` and `mcp` the cookie is never used.
   */
  async function requirePrincipal(input: {
    surface: Surface;
    cookie?: string | undefined;
    authorization?: string | undefined;
    clientKey?: string | undefined;
  }): Promise<MemberPrincipal> {
    const principal = await resolvePrincipal({
      cookie: input.surface === "interface" ? input.cookie : undefined,
      authorization: input.authorization,
      clientKey: input.clientKey,
    });
    if (principal.kind === "anonymous") throw new AuthenticationError();
    return principal;
  }

  const { createToken, listTokens, revokeToken } = tokens;

  const invitations = createInvitations({ db, clock });
  const members = createMembers({ db, clock });
  const settings = createSettings({ db, clock });

  /**
   * Creates the account of an invitee, with the invitation's profile, and opens its session. Counts
   * an attempt of `clientKey` before the link is checked.
   */
  async function acceptInvitation(
    principal: Principal,
    input: {
      token: string;
      login: string;
      displayName: string;
      password: string;
      /** Identifies the client for the rate limit, e.g. its IP address. */
      clientKey?: string | undefined;
    },
  ): Promise<Session> {
    await attempt(`invitation:${(input.clientKey ?? "unknown").slice(0, 80)}`);
    if (!(await invitations.invitationIsValid(principal, input))) throw invalidInvitation();

    const login = validateLogin(input.login);
    const displayName = validateDisplayName(input.displayName);
    const passwordHash = await hashPassword(validatePassword(input.password));

    try {
      return await db.transaction(async (tx) => {
        const now = clock();
        // Of two concurrent calls, only one finds the invitation still pending.
        const [invitation] = await tx
          .update(authInvitations)
          .set({ usedAt: now })
          .where(pendingInvitationOf(input.token, now))
          .returning({ id: authInvitations.id, profile: authInvitations.profile });
        if (!invitation) throw invalidInvitation();
        const [user] = await tx
          .insert(users)
          .values({ displayName, profile: invitation.profile, createdAt: now })
          .returning({ id: users.id });
        if (!user) throw new Error("users insert returned no row");
        await tx.insert(authCredentials).values({ userId: user.id, login, passwordHash });
        await tx
          .update(authInvitations)
          .set({ usedBy: user.id })
          .where(eq(authInvitations.id, invitation.id));
        await tx
          .insert(authEvents)
          .values({ kind: "invitation_accepted", userId: user.id, createdAt: now });
        return openSession(user.id, tx);
      });
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }

  /** The caller's own login, for their Profile: no service gives anyone another member's. */
  async function getOwnLogin(principal: Principal): Promise<string> {
    const member = requireSession(principal);
    const [row] = await db
      .select({ login: authCredentials.login })
      .from(authCredentials)
      .where(eq(authCredentials.userId, member.userId));
    if (!row) throw new NotFoundError();
    return row.login;
  }

  /** Renames the caller. The name they already have writes nothing; no change is journaled. */
  async function changeDisplayName(
    principal: Principal,
    input: { displayName: string },
  ): Promise<void> {
    const member = requireSession(principal);
    const displayName = validateDisplayName(input.displayName);
    try {
      await db
        .update(users)
        .set({ displayName })
        .where(and(eq(users.id, member.userId), ne(users.displayName, displayName)));
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }

  /**
   * Replaces the caller's password, revokes their other sessions and all their tokens, and keeps the
   * session of `sessionToken`. Counts an attempt before the current password is checked.
   */
  async function changePassword(
    principal: Principal,
    input: { currentPassword: string; newPassword: string; sessionToken: string },
  ): Promise<void> {
    const member = requireSession(principal);
    const newPassword = validatePassword(input.newPassword);
    await attempt(`password-change:${member.userId}`);

    const [row] = await db
      .select({ passwordHash: authCredentials.passwordHash })
      .from(authCredentials)
      .where(eq(authCredentials.userId, member.userId));
    const incorrect = () =>
      new ValidationError("Current password is incorrect", ["currentPassword"]);
    if (!row || !(await verifyPassword(row.passwordHash, input.currentPassword))) {
      throw incorrect();
    }
    const passwordHash = await hashPassword(newPassword);

    await db.transaction(async (tx) => {
      const now = clock();
      // Of two concurrent changes, only one still finds the password it verified.
      const [replaced] = await tx
        .update(authCredentials)
        .set({ passwordHash })
        .where(
          and(
            eq(authCredentials.userId, member.userId),
            eq(authCredentials.passwordHash, row.passwordHash),
          ),
        )
        .returning({ userId: authCredentials.userId });
      if (!replaced) throw incorrect();
      await tx
        .delete(authSessions)
        .where(
          and(
            eq(authSessions.userId, member.userId),
            ne(authSessions.tokenHash, sha256Hex(input.sessionToken)),
          ),
        );
      await tx
        .update(authTokens)
        .set({ revokedAt: now })
        .where(and(eq(authTokens.userId, member.userId), isNull(authTokens.revokedAt)));
      await tx
        .insert(authEvents)
        .values({ kind: "password_changed", userId: member.userId, createdAt: now });
    });
  }

  return {
    setupIsOpen,
    createFirstAdmin,
    signInWithPassword,
    createSession,
    revokeSession,
    resolvePrincipal,
    requirePrincipal,
    createToken,
    listTokens,
    revokeToken,
    getOwnLogin,
    changeDisplayName,
    changePassword,
    ...invitations,
    ...members,
    ...settings,
    acceptInvitation,
  };
}

function validateLogin(value: string): string {
  if (!LOGIN_PATTERN.test(value)) {
    throw new ValidationError(
      "Login must be 3 to 40 characters among lowercase letters, digits, '.', '_' and '-'",
      ["login"],
    );
  }
  return value;
}

function validateDisplayName(value: string): string {
  const name = value.trim();
  // Code points, as the SQL `char_length` counts them.
  const length = [...name].length;
  if (length < 1 || length > DISPLAY_NAME_MAX_LENGTH) {
    throw new ValidationError(`Display name must be 1 to ${DISPLAY_NAME_MAX_LENGTH} characters`, [
      "displayName",
    ]);
  }
  return name;
}

function validatePassword(value: string): string {
  if (value.length < PASSWORD_MIN_LENGTH) {
    throw new ValidationError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`, [
      "password",
    ]);
  }
  return value;
}

function mapUniqueViolation(error: unknown): unknown {
  switch (constraintOf(error)) {
    case "users_display_name_unique":
      return new TakenError("Display name is already taken", ["displayName"]);
    case "auth_credentials_login_key":
      return new TakenError("Login is already taken", ["login"]);
    default:
      return error;
  }
}
