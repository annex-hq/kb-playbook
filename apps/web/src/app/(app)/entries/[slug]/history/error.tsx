"use client";

import { Banner } from "../../../../../components/Banner";
import { messages } from "../../../../../messages/en";

/** The history could not be read: `retry` asks the server again. */
export default function HistoryError({ retry }: { retry: () => void }) {
  return (
    <div className="max-w-reading">
      <Banner variant="server" title={messages.historyLoadError} onRetry={retry} />
    </div>
  );
}
