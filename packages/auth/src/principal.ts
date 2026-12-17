import { AuthenticationError, ForbiddenError } from "./errors.ts";

export type Profile = "member" | "admin";

export type TokenScope = "full_access" | "read_only";

export type Credential =
  /** `sessionHash` identifies the `auth_sessions` row the principal comes from. */
  { kind: "session"; sessionHash: string } | { kind: "token"; scope: TokenScope };

export type Member = {
  userId: string;
  displayName: string;
  profile: Profile;
};

/** The one identity every service function receives as its first argument. */
export type Principal =
  | { kind: "anonymous" }
  | {
      kind: "member";
      member: Member;
      credential: Credential;
      /** User id of the admin acting as `member`, when impersonating. */
      impersonatorId?: string;
    };

export type MemberPrincipal = Extract<Principal, { kind: "member" }>;

export const anonymous: Principal = { kind: "anonymous" };

/** Returns the member of the principal, or throws `AuthenticationError` for anonymous. */
export function requireMember(principal: Principal): Member {
  if (principal.kind === "anonymous") {
    throw new AuthenticationError();
  }
  return principal.member;
}

/**
 * Returns the member of an admin principal. Throws `AuthenticationError` for anonymous and
 * `ForbiddenError` for any other profile and for a `read_only` token, whoever owns it.
 */
export function requireAdmin(principal: Principal): Member {
  const member = requireMember(principal);
  const readOnly =
    principal.kind === "member" &&
    principal.credential.kind === "token" &&
    principal.credential.scope === "read_only";
  if (member.profile !== "admin" || readOnly) {
    throw new ForbiddenError();
  }
  return member;
}

/** The member of a principal that signed in with a session: an API token of any scope is refused. */
export function requireSession(principal: Principal): Member {
  const member = requireMember(principal);
  if (principal.kind === "member" && principal.credential.kind === "token") {
    throw new ForbiddenError("An API token cannot do this");
  }
  return member;
}

/** The session hash of a principal that signed in with a session; refuses as `requireSession` does. */
export function requireSessionHash(principal: Principal): string {
  requireSession(principal);
  if (principal.kind !== "member" || principal.credential.kind !== "session") {
    throw new ForbiddenError();
  }
  return principal.credential.sessionHash;
}
