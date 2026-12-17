import { ForbiddenError, NotFoundError, type Principal } from "@annex-hq/auth";
import { ConflictError, type createKnowledge, EntryValidationError } from "@annex-hq/knowledge";
import { ENTRY_LIMITS, TAG_MAX_LENGTH, TAGS_MAX_COUNT } from "@annex-hq/knowledge/rules";
import { messages } from "../../../messages/en";
import { text } from "../../(auth)/auth-actions";
import type { EntryFormState, EntryFormValues } from "./form-state";

type Knowledge = Pick<
  ReturnType<typeof createKnowledge>,
  "createEntry" | "deleteEntry" | "getEntryHistory" | "updateEntry" | "verifyEntry"
>;

function readValues(data: FormData): EntryFormValues {
  return {
    title: text(data, "title"),
    slug: text(data, "slug"),
    summary: text(data, "summary"),
    appliesWhen: text(data, "appliesWhen"),
    rule: text(data, "rule"),
    rationale: text(data, "rationale"),
    tags: text(data, "tags"),
    notAppliesWhen: text(data, "notAppliesWhen"),
    alternatives: text(data, "alternatives"),
    body: text(data, "body"),
    status: text(data, "status"),
    // A switch that is off submits nothing.
    private: data.has("private"),
  };
}

/** The message of each field the service refused. */
function errorMessages({ problems }: EntryValidationError): EntryFormState["errors"] {
  return Object.fromEntries(
    Object.entries(problems).map(([field, problem]) => {
      if (field === "tags") {
        return [
          field,
          problem === "too_many"
            ? messages.tagsTooMany(TAGS_MAX_COUNT)
            : messages.tagsInvalid(TAG_MAX_LENGTH),
        ];
      }
      if (field === "status") return [field, messages.statusInvalid];
      if (problem === "too_long") {
        return [field, messages.textTooLong(ENTRY_LIMITS[field as keyof typeof ENTRY_LIMITS])];
      }
      if (problem === "invalid") return [field, messages.slugInvalid];
      return [field, messages.entryRequired[field as keyof typeof messages.entryRequired]];
    }),
  );
}

/** The behaviour of the entry form, on injected services and principal. */
export function createEntryActions({
  knowledge,
  principal,
}: {
  knowledge: Knowledge;
  principal: () => Promise<Principal>;
}) {
  async function create(data: FormData): Promise<EntryFormState | { redirect: string }> {
    const values = readValues(data);
    try {
      const { slug } = await knowledge.createEntry(await principal(), {
        ...values,
        tags: values.tags.split(","),
      });
      // The flag makes the entry page say that the entry was created.
      return { redirect: `/entries/${slug}?created=1` };
    } catch (error) {
      if (error instanceof EntryValidationError) return { errors: errorMessages(error), values };
      if (error instanceof ConflictError && error.code === "slug_taken") {
        return { errors: { slug: messages.slugTaken }, values };
      }
      throw error;
    }
  }

  async function update(
    slug: string,
    data: FormData,
  ): Promise<EntryFormState | { redirect: string }> {
    const values = readValues(data);
    try {
      await knowledge.updateEntry(await principal(), slug, {
        ...values,
        tags: values.tags.split(","),
        expectedUpdatedAt: new Date(text(data, "expectedUpdatedAt")),
      });
      // Also when nothing changed: the entry page says that the entry is saved.
      return { redirect: `/entries/${slug}?saved=1` };
    } catch (error) {
      if (error instanceof EntryValidationError) return { errors: errorMessages(error), values };
      if (error instanceof NotFoundError) return { errors: {}, values, refusal: "not_found" };
      if (error instanceof ConflictError && error.code === "entry_changed") {
        return { errors: {}, values, refusal: "changed" };
      }
      // The session of a page is never read-only: the one refusal left is the Private switch.
      if (error instanceof ForbiddenError) {
        return { errors: {}, values, refusal: "private_forbidden" };
      }
      throw error;
    }
  }

  /** Runs `write`, then goes `to`; a vanished entry goes to its page, which says it is not found. */
  async function act(
    slug: string,
    write: Promise<void>,
    to: string,
  ): Promise<{ redirect: string }> {
    try {
      await write;
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      return { redirect: `/entries/${slug}` };
    }
    return { redirect: to };
  }

  async function verify(slug: string) {
    const write = knowledge.verifyEntry(await principal(), slug);
    return act(slug, write, `/entries/${slug}?verified=1`);
  }

  async function remove(slug: string) {
    const write = knowledge.deleteEntry(await principal(), slug);
    return act(slug, write, "/?deleted=1");
  }

  /** The page of history after the line `cursor`; `null` once the entry is not found. */
  async function history(slug: string, cursor: number) {
    try {
      return await knowledge.getEntryHistory(await principal(), slug, cursor);
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      return null;
    }
  }

  return { create, update, verify, remove, history };
}
