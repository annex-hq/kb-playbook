import { getDb } from "@annex-hq/database";
import { env } from "./env.ts";
import { limit } from "./rate-limit.ts";
import { createAuth } from "./service.ts";

let instance: ReturnType<typeof createAuth> | undefined;

/** The services on the application database, the application rate limiter and the deployment's setup secret. */
function auth() {
  instance ??= createAuth({ db: getDb(), limit, setupSecret: env.SETUP_SECRET });
  return instance;
}

export const setupIsOpen: ReturnType<typeof createAuth>["setupIsOpen"] = (...args) =>
  auth().setupIsOpen(...args);
export const createFirstAdmin: ReturnType<typeof createAuth>["createFirstAdmin"] = (...args) =>
  auth().createFirstAdmin(...args);
export const signInWithPassword: ReturnType<typeof createAuth>["signInWithPassword"] = (...args) =>
  auth().signInWithPassword(...args);
export const createSession: ReturnType<typeof createAuth>["createSession"] = (...args) =>
  auth().createSession(...args);
export const revokeSession: ReturnType<typeof createAuth>["revokeSession"] = (...args) =>
  auth().revokeSession(...args);
export const resolvePrincipal: ReturnType<typeof createAuth>["resolvePrincipal"] = (...args) =>
  auth().resolvePrincipal(...args);
export const requirePrincipal: ReturnType<typeof createAuth>["requirePrincipal"] = (...args) =>
  auth().requirePrincipal(...args);
export const createToken: ReturnType<typeof createAuth>["createToken"] = (...args) =>
  auth().createToken(...args);
export const listTokens: ReturnType<typeof createAuth>["listTokens"] = (...args) =>
  auth().listTokens(...args);
export const revokeToken: ReturnType<typeof createAuth>["revokeToken"] = (...args) =>
  auth().revokeToken(...args);
export const createInvitation: ReturnType<typeof createAuth>["createInvitation"] = (...args) =>
  auth().createInvitation(...args);
export const listInvitations: ReturnType<typeof createAuth>["listInvitations"] = (...args) =>
  auth().listInvitations(...args);
export const revokeInvitation: ReturnType<typeof createAuth>["revokeInvitation"] = (...args) =>
  auth().revokeInvitation(...args);
export const invitationIsValid: ReturnType<typeof createAuth>["invitationIsValid"] = (...args) =>
  auth().invitationIsValid(...args);
export const acceptInvitation: ReturnType<typeof createAuth>["acceptInvitation"] = (...args) =>
  auth().acceptInvitation(...args);
export const listMembers: ReturnType<typeof createAuth>["listMembers"] = (...args) =>
  auth().listMembers(...args);
export const deactivateMember: ReturnType<typeof createAuth>["deactivateMember"] = (...args) =>
  auth().deactivateMember(...args);
export const reactivateMember: ReturnType<typeof createAuth>["reactivateMember"] = (...args) =>
  auth().reactivateMember(...args);
export const getOwnLogin: ReturnType<typeof createAuth>["getOwnLogin"] = (...args) =>
  auth().getOwnLogin(...args);
export const changeDisplayName: ReturnType<typeof createAuth>["changeDisplayName"] = (...args) =>
  auth().changeDisplayName(...args);
export const changePassword: ReturnType<typeof createAuth>["changePassword"] = (...args) =>
  auth().changePassword(...args);
export const getInvitationValidityDays: ReturnType<typeof createAuth>["getInvitationValidityDays"] =
  (...args) => auth().getInvitationValidityDays(...args);
export const setInvitationValidityDays: ReturnType<typeof createAuth>["setInvitationValidityDays"] =
  (...args) => auth().setInvitationValidityDays(...args);
