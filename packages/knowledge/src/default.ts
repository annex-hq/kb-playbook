import { getDb } from "@annex-hq/database";
import { createKnowledge } from "./service.ts";

let instance: ReturnType<typeof createKnowledge> | undefined;

/** The services on the application database. */
function knowledge() {
  instance ??= createKnowledge({ db: getDb() });
  return instance;
}

export const createEntry: ReturnType<typeof createKnowledge>["createEntry"] = (...args) =>
  knowledge().createEntry(...args);
export const getEntry: ReturnType<typeof createKnowledge>["getEntry"] = (...args) =>
  knowledge().getEntry(...args);
export const listEntries: ReturnType<typeof createKnowledge>["listEntries"] = (...args) =>
  knowledge().listEntries(...args);
export const getEntryForEdit: ReturnType<typeof createKnowledge>["getEntryForEdit"] = (...args) =>
  knowledge().getEntryForEdit(...args);
export const verifyEntry: ReturnType<typeof createKnowledge>["verifyEntry"] = (...args) =>
  knowledge().verifyEntry(...args);
export const deleteEntry: ReturnType<typeof createKnowledge>["deleteEntry"] = (...args) =>
  knowledge().deleteEntry(...args);
export const updateEntry: ReturnType<typeof createKnowledge>["updateEntry"] = (...args) =>
  knowledge().updateEntry(...args);
export const getEntryHistory: ReturnType<typeof createKnowledge>["getEntryHistory"] = (...args) =>
  knowledge().getEntryHistory(...args);
