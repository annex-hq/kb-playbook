"use server";

import * as auth from "@annex-hq/auth";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getPrincipal } from "../../../lib/principal";
import { createAccountActions } from "./account-actions";
import type { NameState, PasswordState } from "./form-state";

const actions = () => createAccountActions({ auth, principal: getPrincipal, cookies });

export async function changeDisplayNameAction(
  _state: NameState | undefined,
  data: FormData,
): Promise<NameState> {
  const state = await actions().rename(data);
  revalidatePath("/account");
  return state;
}

// The passwords come in the form data, which Next's development log does not print.
export async function changePasswordAction(
  _state: PasswordState,
  data: FormData,
): Promise<PasswordState> {
  const state = await actions().changePassword(data);
  revalidatePath("/account");
  return state;
}

// The token travels only in the result of this action, never in the arguments of one: Next logs those.
export async function createTokenAction(
  data: FormData,
): Promise<{ token: string } | { error: string }> {
  const created = await actions().createToken(data);
  revalidatePath("/account");
  return created;
}

export async function revokeTokenAction(id: string): Promise<void> {
  await actions().revokeToken(id);
  revalidatePath("/account");
}
