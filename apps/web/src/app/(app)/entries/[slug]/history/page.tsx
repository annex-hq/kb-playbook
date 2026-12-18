import { NotFoundError } from "@annex-hq/auth";
import { getEntryHistory, type HistoryPage } from "@annex-hq/knowledge";
import { notFound } from "next/navigation";
import { getPrincipal } from "../../../../../lib/principal";
import { messages } from "../../../../../messages/en";
import { HistoryList } from "./HistoryList";

export default async function EntryHistoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let history: HistoryPage;
  try {
    history = await getEntryHistory(await getPrincipal(), slug);
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
    notFound();
  }
  return (
    <div className="flex max-w-reading flex-col gap-4 break-words">
      <a
        href={`/entries/${slug}`}
        className="inline-flex h-11 items-center self-start text-accent underline-offset-4 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
      >
        {messages.backToEntry}
      </a>
      <h1 className="text-2xl font-semibold">{messages.historyTitle}</h1>
      <HistoryList slug={slug} first={history} />
    </div>
  );
}
