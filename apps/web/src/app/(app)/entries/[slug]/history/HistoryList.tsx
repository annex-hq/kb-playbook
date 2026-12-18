"use client";

import type { HistoryLine, HistoryPage } from "@annex-hq/knowledge";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Banner } from "../../../../../components/Banner";
import { Button } from "../../../../../components/Button";
import { messages } from "../../../../../messages/en";
import { DateValue } from "../../../accounts/DateValue";
import { loadHistoryAction } from "../../actions";

/** A changed field is named as its form labels it. */
const fieldLabels: Record<string, string> = {
  ...messages.entryFieldLabels,
  verifiedAt: messages.verifiedLabel,
};

/** The lines of a history, from the first page on, with "Load more" while older ones follow. */
export function HistoryList({ slug, first }: { slug: string; first: HistoryPage }) {
  const [lines, setLines] = useState<HistoryLine[]>(first.lines);
  const [hasMore, setHasMore] = useState(first.hasMore);
  const [failed, setFailed] = useState(false);
  const [loading, startLoading] = useTransition();
  const router = useRouter();

  const loadMore = () => {
    const last = lines.at(-1);
    if (!last) return;
    setFailed(false);
    startLoading(async () => {
      try {
        const next = await loadHistoryAction(slug, last.id);
        // The entry is gone or hidden: rendering the page again says that it is not found.
        if (!next) return router.refresh();
        setLines((shown) => [...shown, ...next.lines]);
        setHasMore(next.hasMore);
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <>
      <ul className="flex flex-col gap-3">
        {lines.map((line) => (
          <li key={line.id} className="rounded-card border border-border bg-surface p-4">
            <p className="text-text-muted">
              <DateValue date={line.createdAt} />
            </p>
            <p>
              <span className="font-semibold">{line.userName}</span>
              {" · "}
              <span>{messages.historyActions[line.action]}</span>
            </p>
            {line.fields.length === 0 ? null : (
              <p>
                {messages.historyFields(
                  line.fields.map((field) => fieldLabels[field] ?? field).join(", "),
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
      {failed ? (
        <Banner variant="server" title={messages.historyLoadError} onRetry={loadMore} />
      ) : null}
      {hasMore && !failed ? (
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
