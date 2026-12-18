"use server";

import type { EntryListPage, HistoryPage } from "@annex-hq/knowledge";
import * as knowledge from "@annex-hq/knowledge";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPrincipal } from "../../../lib/principal";
import { type ListFilters, listOptions } from "../list-params";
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

/** Nothing is revalidated, so a refusal leaves the edit page, and what was typed, as they are. */
export async function updateEntryAction(
  slug: string,
  _state: EntryFormState,
  data: FormData,
): Promise<EntryFormState> {
  const outcome = await createEntryActions({ knowledge, principal: getPrincipal }).update(
    slug,
    data,
  );
  if ("redirect" in outcome) redirect(outcome.redirect);
  return outcome;
}

export async function verifyEntryAction(slug: string): Promise<void> {
  const outcome = await createEntryActions({ knowledge, principal: getPrincipal }).verify(slug);
  revalidatePath(`/entries/${slug}`);
  redirect(outcome.redirect);
}

export async function deleteEntryAction(slug: string): Promise<void> {
  const outcome = await createEntryActions({ knowledge, principal: getPrincipal }).remove(slug);
  revalidatePath("/");
  revalidatePath(`/entries/${slug}`);
  redirect(outcome.redirect);
}

/** The page of the home list with these filters from `offset`, for "Load more". */
export async function loadEntriesAction(
  filters: ListFilters,
  offset: number,
): Promise<EntryListPage> {
  return knowledge.listEntries(await getPrincipal(), listOptions(filters, offset));
}

export async function loadHistoryAction(slug: string, cursor: number): Promise<HistoryPage | null> {
  return createEntryActions({ knowledge, principal: getPrincipal }).history(slug, cursor);
}
