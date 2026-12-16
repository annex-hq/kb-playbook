"use server";

import * as auth from "@annex-hq/auth";
import { revalidatePath } from "next/cache";
import { env } from "../../../env";
import { getPrincipal } from "../../../lib/principal";
import { createInvitationActions } from "./invitation-actions";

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
