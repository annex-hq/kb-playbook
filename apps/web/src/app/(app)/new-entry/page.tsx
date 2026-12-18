import { messages } from "../../../messages/en";
import { EntryForm } from "../entries/EntryForm";

export default function NewEntryPage() {
  return (
    <div className="flex max-w-reading flex-col gap-6">
      <h1 className="text-2xl font-semibold">{messages.newEntryTitle}</h1>
      <EntryForm />
    </div>
  );
}
