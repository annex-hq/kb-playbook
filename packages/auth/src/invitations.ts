import { authEvents, authInvitations, users } from "@annex-hq/database";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { newToken, sha256Hex } from "./crypto.ts";
import { NotFoundError, ValidationError } from "./errors.ts";
import type { Principal, Profile } from "./principal.ts";
import { requireAdmin } from "./principal.ts";
import { readInvitationValidityDays } from "./settings.ts";

const PROFILES: readonly Profile[] = ["member", "admin"];
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type InvitationSummary = {
  id: string;
  profile: Profile;
  /** Display name of the admin who created the invitation. */
  invitedBy: string;
  createdAt: Date;
  expiresAt: Date;
};

/** Neither used, revoked nor expired at `now`. */
const pendingAt = (now: Date) =>
  and(
    isNull(authInvitations.usedAt),
    isNull(authInvitations.revokedAt),
    gt(authInvitations.expiresAt, now),
  );

/** The pending invitation of the link `token`. */
export const pendingInvitationOf = (token: string, now: Date) =>
  and(eq(authInvitations.tokenHash, sha256Hex(token)), pendingAt(now));

/** One error for an unknown, malformed, used, expired and revoked link. */
export const invalidInvitation = () =>
  new ValidationError("This invitation is no longer valid", ["token"]);

type Dependencies = {
  db: PgDatabase<PgQueryResultHKT>;
  clock: () => Date;
};

export function createInvitations({ db, clock }: Dependencies) {
  async function record(kind: string, userId: string) {
    await db.insert(authEvents).values({ kind, userId, createdAt: clock() });
  }

  const pending = () => pendingAt(clock());

  /** Whether the link `token` can still be accepted. Counts no attempt. */
  async function invitationIsValid(
    _principal: Principal,
    input: { token: string },
  ): Promise<boolean> {
    const [row] = await db
      .select({ id: authInvitations.id })
      .from(authInvitations)
      .where(pendingInvitationOf(input.token, clock()));
    return row !== undefined;
  }

  /** Creates an invitation and returns its link token, which is never stored nor returned again. */
  async function createInvitation(
    principal: Principal,
    input: { profile?: Profile },
  ): Promise<{ id: string; token: string; profile: Profile; expiresAt: Date }> {
    const admin = requireAdmin(principal);
    const profile = input.profile ?? "member";
    if (!PROFILES.includes(profile)) {
      throw new ValidationError("Profile must be member or admin", ["profile"]);
    }
    const token = newToken();
    const now = clock();
    const days = await readInvitationValidityDays(db);
    const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    const [row] = await db
      .insert(authInvitations)
      .values({
        tokenHash: sha256Hex(token),
        profile,
        createdBy: admin.userId,
        createdAt: now,
        expiresAt,
      })
      .returning({ id: authInvitations.id });
    if (!row) throw new Error("auth_invitations insert returned no row");
    await record("invitation_created", admin.userId);
    return { id: row.id, token, profile, expiresAt };
  }

  /** The pending invitations of every admin, newest first. Never a hash. */
  async function listInvitations(principal: Principal): Promise<InvitationSummary[]> {
    requireAdmin(principal);
    return db
      .select({
        id: authInvitations.id,
        profile: authInvitations.profile,
        invitedBy: users.displayName,
        createdAt: authInvitations.createdAt,
        expiresAt: authInvitations.expiresAt,
      })
      .from(authInvitations)
      .innerJoin(users, eq(users.id, authInvitations.createdBy))
      .where(pending())
      .orderBy(desc(authInvitations.createdAt));
  }

  /** Revokes a pending invitation. One that is no longer pending is left as it is. */
  async function revokeInvitation(principal: Principal, input: { id: string }): Promise<void> {
    const admin = requireAdmin(principal);
    // The database refuses to compare a uuid column with anything else.
    if (!UUID_PATTERN.test(input.id)) throw new NotFoundError();
    const revoked = await db
      .update(authInvitations)
      .set({ revokedAt: clock() })
      .where(and(eq(authInvitations.id, input.id), pending()))
      .returning({ id: authInvitations.id });
    if (revoked.length > 0) {
      await record("invitation_revoked", admin.userId);
      return;
    }
    const [existing] = await db
      .select({ id: authInvitations.id })
      .from(authInvitations)
      .where(eq(authInvitations.id, input.id));
    if (!existing) throw new NotFoundError();
  }

  return { createInvitation, listInvitations, revokeInvitation, invitationIsValid };
}
