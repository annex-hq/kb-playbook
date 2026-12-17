import { authEvents, authSessions, authTokens, users } from "@annex-hq/database";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { API_TOKEN_PATTERN, newApiToken, sha256Hex } from "./crypto.ts";
import { AuthenticationError, NotFoundError, ValidationError } from "./errors.ts";
import { UUID_PATTERN } from "./invitations.ts";
import { lockPassword } from "./members.ts";
import type { MemberPrincipal, Principal, Profile, TokenScope } from "./principal.ts";
import { requireMember, requireSession, requireSessionHash } from "./principal.ts";

export const TOKEN_NAME_MAX_LENGTH = 60;
export const TOKEN_SCOPES: readonly TokenScope[] = ["full_access", "read_only"];

export type TokenSummary = {
  id: string;
  name: string;
  scope: TokenScope;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

type Dependencies = {
  db: PgDatabase<PgQueryResultHKT>;
  clock: () => Date;
};

/** Reads the token of an `Authorization: Bearer <token>` header; undefined for any other form. */
export function bearerToken(authorization: string): string | undefined {
  return /^Bearer +(\S+)$/i.exec(authorization.trim())?.[1];
}

export function createTokens({ db, clock }: Dependencies) {
  async function record(kind: string, userId: string) {
    await db.insert(authEvents).values({ kind, userId, createdAt: clock() });
  }

  /**
   * Creates a token for the signed-in member and returns its plaintext, which is never stored and
   * never shown again. A token cannot create tokens. A session revoked since the principal was
   * resolved gets `AuthenticationError`.
   */
  async function createToken(
    principal: Principal,
    input: { name: string; scope: TokenScope },
  ): Promise<TokenSummary & { token: string }> {
    const member = requireSession(principal);
    const sessionHash = requireSessionHash(principal);
    const name = input.name.trim();
    // Code points, as the SQL `char_length` counts them.
    const length = [...name].length;
    if (length < 1 || length > TOKEN_NAME_MAX_LENGTH) {
      throw new ValidationError(`Token name must be 1 to ${TOKEN_NAME_MAX_LENGTH} characters`);
    }
    if (!TOKEN_SCOPES.includes(input.scope)) {
      throw new ValidationError("Token scope must be full_access or read_only");
    }
    const token = newApiToken();
    const row = await db.transaction(async (tx) => {
      await lockPassword(tx, member.userId);
      // Read under the lock: a password change may have revoked the session of this request.
      const [session] = await tx
        .select({ userId: authSessions.userId })
        .from(authSessions)
        .where(
          and(eq(authSessions.tokenHash, sessionHash), eq(authSessions.userId, member.userId)),
        );
      if (!session) throw new AuthenticationError();
      const [created] = await tx
        .insert(authTokens)
        .values({
          userId: member.userId,
          name,
          scope: input.scope,
          tokenHash: sha256Hex(token),
          createdAt: clock(),
        })
        .returning(summaryColumns);
      if (!created) throw new Error("auth_tokens insert returned no row");
      await tx
        .insert(authEvents)
        .values({ kind: "token_created", userId: member.userId, createdAt: clock() });
      return created;
    });
    return { ...row, token };
  }

  /** The caller's own active tokens, newest first. Never a hash. */
  async function listTokens(principal: Principal): Promise<TokenSummary[]> {
    const member = requireMember(principal);
    return db
      .select(summaryColumns)
      .from(authTokens)
      .where(and(eq(authTokens.userId, member.userId), isNull(authTokens.revokedAt)))
      .orderBy(desc(authTokens.createdAt));
  }

  /** Revokes one of the caller's tokens. Revoking a revoked token changes nothing. */
  async function revokeToken(principal: Principal, input: { id: string }): Promise<void> {
    const member = requireSession(principal);
    // The database refuses to compare a uuid column with anything else.
    if (!UUID_PATTERN.test(input.id)) throw new NotFoundError();
    const [own] = await db
      .select({ revokedAt: authTokens.revokedAt })
      .from(authTokens)
      .where(and(eq(authTokens.id, input.id), eq(authTokens.userId, member.userId)));
    if (!own) throw new NotFoundError();
    if (own.revokedAt) return;
    await db
      .update(authTokens)
      .set({ revokedAt: clock() })
      .where(and(eq(authTokens.id, input.id), isNull(authTokens.revokedAt)));
    await record("token_revoked", member.userId);
  }

  /**
   * The member principal of a valid token, undefined for a malformed, unknown or revoked token and
   * for a deactivated owner. Records the use.
   */
  async function resolveToken(token: string): Promise<MemberPrincipal | undefined> {
    if (!API_TOKEN_PATTERN.test(token)) return undefined;
    const [row] = await db
      .select({
        id: authTokens.id,
        scope: authTokens.scope,
        userId: users.id,
        displayName: users.displayName,
        profile: users.profile,
      })
      .from(authTokens)
      .innerJoin(users, eq(users.id, authTokens.userId))
      .where(
        and(
          eq(authTokens.tokenHash, sha256Hex(token)),
          isNull(authTokens.revokedAt),
          eq(users.active, true),
        ),
      );
    if (!row) return undefined;
    await db.update(authTokens).set({ lastUsedAt: clock() }).where(eq(authTokens.id, row.id));
    return {
      kind: "member",
      member: { userId: row.userId, displayName: row.displayName, profile: row.profile as Profile },
      credential: { kind: "token", scope: row.scope },
    };
  }

  return { createToken, listTokens, revokeToken, resolveToken };
}

const summaryColumns = {
  id: authTokens.id,
  name: authTokens.name,
  scope: authTokens.scope,
  createdAt: authTokens.createdAt,
  lastUsedAt: authTokens.lastUsedAt,
  revokedAt: authTokens.revokedAt,
};
