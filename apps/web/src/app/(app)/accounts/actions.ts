"use server";

import * as auth from "@annex-hq/auth";
import { revalidatePath } from "next/cache";
import { env } from "../../../env";
import { getPrincipal } from "../../../lib/principal";
import type { ValidityState } from "./form-state";
import { createInvitationActions } from "./invitation-actions";
import { createMemberActions } from "./member-actions";

const actions = () =>
  createInvitationActions({ auth, principal: getPrincipal, appUrl: env.APP_URL });

// The link travels only in the result of this action, never in the arguments of one: Next logs those.
export async function createInvitationAction(data: FormData): Promise<{ link: string }> {
  const created = await actions().create(data);
  revalidatePath("/accounts");
  return created;
}

export async function revokeInvitationAction(id: string): Promise<void> {
  await actions().revoke(id);
  revalidatePath("/accounts");
}

export async function setInvitationValidityAction(
  _state: ValidityState | undefined,
  data: FormData,
): Promise<ValidityState> {
  const state = await actions().setValidity(data);
  revalidatePath("/accounts");
  return state;
}

const memberActions = () => createMemberActions({ auth, principal: getPrincipal });

export async function deactivateMemberAction(userId: string): Promise<void> {
  await memberActions().deactivate(userId);
  revalidatePath("/accounts");
}

export async function reactivateMemberAction(userId: string): Promise<void> {
  await memberActions().reactivate(userId);
  revalidatePath("/accounts");
}
