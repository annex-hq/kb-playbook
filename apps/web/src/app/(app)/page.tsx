import { listEntries } from "@annex-hq/knowledge";
import { getPrincipal } from "../../lib/principal";
import { messages } from "../../messages/en";
import { EntryToast } from "./entries/[slug]/EntryToast";

const linkClass =
  "flex min-h-11 items-center font-semibold text-accent outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const { deleted } = await searchParams;
  const { items: entries } = await listEntries(await getPrincipal());
  return (
    <div className="flex max-w-reading flex-col gap-6">
      <h1 className="text-2xl font-semibold">{messages.entriesTitle}</h1>
      {entries.length === 0 ? (
        <div>
          <p className="text-text-muted">{messages.noEntries}</p>
          <a href="/new-entry" className={linkClass}>
            {messages.newEntryLink}
          </a>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {entries.map((entry) => (
            <li
              key={entry.slug}
              className="flex flex-col rounded-card border border-border bg-surface px-4 py-2 break-words"
            >
              <a href={`/entries/${entry.slug}`} className={linkClass}>
                {entry.title}
              </a>
              <p className="text-text-muted">{entry.summary}</p>
            </li>
          ))}
        </ul>
      )}
      {deleted ? <EntryToast message={messages.entryDeleted} /> : null}
    </div>
  );
}
