import { NotFoundError } from "@annex-hq/auth";
import { type Entry, getEntry } from "@annex-hq/knowledge";
import { notFound } from "next/navigation";
import { Markdown } from "../../../../components/Markdown";
import { getPrincipal } from "../../../../lib/principal";
import { messages } from "../../../../messages/en";
import { DateValue } from "../../accounts/DateValue";
import { EntryToast } from "./EntryToast";

const SECTIONS = [
  "rule",
  "rationale",
  "appliesWhen",
  "notAppliesWhen",
  "alternatives",
  "body",
] as const;

const MARKDOWN = new Set<string>(["rule", "rationale", "alternatives", "body"]);

const badgeClass = "rounded-pill border border-border-strong px-2 text-sm";

const actionClass =
  "inline-flex h-11 items-center justify-center rounded-field border border-border-strong px-4 font-semibold outline-offset-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent";

export default async function EntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ created?: string; saved?: string }>;
}) {
  const { slug } = await params;
  let entry: Entry;
  try {
    entry = await getEntry(await getPrincipal(), slug);
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
    notFound();
  }
  const { created, saved } = await searchParams;
  let done: string | undefined;
  if (created) done = messages.entryCreated;
  if (saved) done = messages.entrySaved;

  return (
    <article className="flex max-w-reading flex-col gap-6 break-words">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{entry.title}</h1>
        <p className="flex flex-wrap gap-2">
          <span className={badgeClass}>{messages.statusNames[entry.status]}</span>
          {entry.private ? <span className={badgeClass}>{messages.privateBadge}</span> : null}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4">
          <dt className="text-text-muted">{messages.ownerLabel}</dt>
          <dd>{entry.authorName}</dd>
          <dt className="text-text-muted">{messages.verifiedLabel}</dt>
          <dd>
            <DateValue date={entry.verifiedAt} />
          </dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <a href={`/entries/${entry.slug}/edit`} className={actionClass}>
            {messages.editEntryLink}
          </a>
        </div>
      </div>
      {SECTIONS.map((section) =>
        entry[section] === null ? null : (
          <section key={section} className="flex flex-col gap-2">
            <h2 className="text-xl font-semibold">{messages.entryFieldLabels[section]}</h2>
            {MARKDOWN.has(section) ? (
              <Markdown>{entry[section]}</Markdown>
            ) : (
              <p className="whitespace-pre-wrap">{entry[section]}</p>
            )}
          </section>
        ),
      )}
      {done ? <EntryToast message={done} /> : null}
    </article>
  );
}
