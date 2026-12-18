import { NotFoundError } from "@annex-hq/auth";
import { type EditableEntry, getEntryForEdit } from "@annex-hq/knowledge";
import { notFound } from "next/navigation";
import { getPrincipal } from "../../../../../lib/principal";
import { messages } from "../../../../../messages/en";
import { EntryForm } from "../../EntryForm";
import { entryFormValues } from "../../form-state";

export default async function EditEntryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let entry: EditableEntry;
  try {
    entry = await getEntryForEdit(await getPrincipal(), slug);
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
    notFound();
  }

  return (
    <div className="flex max-w-reading flex-col gap-6">
      <h1 className="text-2xl font-semibold">{messages.editEntryTitle}</h1>
      <EntryForm
        entry={{
          slug: entry.slug,
          values: entryFormValues(entry),
          updatedAt: entry.updatedAt.toISOString(),
          canMakePrivate: entry.canMakePrivate,
        }}
      />
    </div>
  );
}
