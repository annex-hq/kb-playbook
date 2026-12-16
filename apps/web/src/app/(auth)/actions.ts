"use server";

import * as auth from "@annex-hq/auth";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { env } from "../../env";
import { clientKey } from "../../lib/client-key";
import { createAuthActions, type Outcome } from "./auth-actions";
import type { AcceptState, FormState, SetupField, SignInField } from "./form-state";

const actions = () =>
  createAuthActions({
    auth,
    cookies,
    secure: new URL(env.APP_URL).protocol === "https:",
    clientKey: async () => clientKey(await headers()),
  });

function finish<Field extends string>(outcome: Outcome<Field>): FormState<Field> {
  if ("redirect" in outcome) redirect(outcome.redirect);
  if ("notFound" in outcome) notFound();
  return outcome;
}

export async function setupAction(
  _state: FormState<SetupField>,
  data: FormData,
): Promise<FormState<SetupField>> {
  return finish(await actions().setup(data));
}

export async function signInAction(
  _state: FormState<SignInField>,
  data: FormData,
): Promise<FormState<SignInField>> {
  return finish(await actions().signIn(data));
}

// The token comes in the form data, which Next's development log does not print.
export async function acceptInvitationAction(
  _state: AcceptState,
  data: FormData,
): Promise<AcceptState> {
  const outcome = await actions().accept(data);
  if ("redirect" in outcome) redirect(outcome.redirect);
  return outcome;
}

export async function signOutAction(): Promise<void> {
  redirect((await actions().signOut()).redirect);
}
