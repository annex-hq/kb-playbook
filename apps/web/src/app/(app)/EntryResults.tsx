"use client";

import type { EntryListPage, EntrySummary } from "@annex-hq/knowledge";
import { useState, useTransition } from "react";
import { Banner } from "../../components/Banner";
import { Button } from "../../components/Button";
import { messages } from "../../messages/en";
import { DateValue } from "./accounts/DateValue";
import { loadEntriesAction } from "./entries/actions";
import { Highlight } from "./Highlight";
import { type ListFilters, searchWords } from "./list-params";

const badgeClass = "rounded-pill border border-border-strong px-2 text-sm";

function EntryCard({ entry, words }: { entry: EntrySummary; words: string[] }) {
  return (
    <li className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 break-words">
      <h2 className="text-lg font-semibold">
        <a
          href={`/entries/${entry.slug}`}
          className="flex min-h-11 items-center text-accent outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Highlight text={entry.title} words={words} />
        </a>
      </h2>
      <p className="line-clamp-2 text-text-muted">
        <Highlight text={entry.summary} words={words} />
      </p>
      <p className="flex flex-wrap gap-2">
        <span className={badgeClass}>{messages.statusNames[entry.status]}</span>
        {entry.private ? <span className={badgeClass}>{messages.privateBadge}</span> : null}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 text-sm">
        <dt className="text-text-muted">{messages.ownerLabel}</dt>
        <dd>{entry.authorName}</dd>
        <dt className="text-text-muted">{messages.updatedLabel}</dt>
        <dd>
          <DateValue date={entry.updatedAt} />
        </dd>
        {entry.tags.length === 0 ? null : (
          <>
            <dt className="text-text-muted">{messages.entryFieldLabels.tags}</dt>
            <dd>{entry.tags.join(", ")}</dd>
          </>
        )}
      </dl>
    </li>
  );
}

/**
 * The cards of the first page, then "Load more" while entries follow, appended like the history
 * list. Keyed on the filters by the page, so a new search starts again from its first page.
 */
export function EntryResults({ filters, first }: { filters: ListFilters; first: EntryListPage }) {
  const [items, setItems] = useState(first.items);
  const [total, setTotal] = useState(first.total);
  const [failed, setFailed] = useState(false);
  const [loading, startLoading] = useTransition();
  const words = searchWords(filters.q);

  const loadMore = () => {
    setFailed(false);
    startLoading(async () => {
      try {
        const next = await loadEntriesAction(filters, items.length);
        setItems((shown) => [...shown, ...next.items]);
        setTotal(next.total);
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <>
      <p aria-live="polite" className="text-text-muted">
        {messages.entriesCount(items.length, total)}
      </p>
      <ul className="grid gap-3 desktop:grid-cols-2">
        {items.map((entry) => (
          <EntryCard key={entry.slug} entry={entry} words={words} />
        ))}
      </ul>
      {failed ? (
        <Banner variant="server" title={messages.entriesLoadError} onRetry={loadMore} />
      ) : null}
      {items.length < total && !failed ? (
        <Button
          variant="secondary"
          fullWidth
          className="tablet:self-start"
          loading={loading}
          onClick={loadMore}
        >
          {messages.loadMore}
        </Button>
      ) : null}
    </>
  );
}
