"use server";

import * as knowledge from "@annex-hq/knowledge";
import { redirect } from "next/navigation";
import { getPrincipal } from "../../../lib/principal";
import { createEntryActions } from "./entry-actions";
import type { EntryFormState } from "./form-state";

export async function createEntryAction(
  _state: EntryFormState,
  data: FormData,
): Promise<EntryFormState> {
  const outcome = await createEntryActions({ knowledge, principal: getPrincipal }).create(data);
  if ("redirect" in outcome) redirect(outcome.redirect);
  return outcome;
}
