import { listEntries } from "@annex-hq/knowledge";
import { getPrincipal } from "../../lib/principal";
import { messages } from "../../messages/en";
import { EntryFilters } from "./EntryFilters";
import { EntryResults } from "./EntryResults";
import { EntryToast } from "./entries/[slug]/EntryToast";
import {
  isFiltered,
  listHref,
  listOptions,
  readListParams,
  type SearchParams,
} from "./list-params";

const linkClass =
  "flex min-h-11 items-center self-start font-semibold text-accent outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent";

export default async function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filters = readListParams(params);
  const principal = await getPrincipal();
  const first = await listEntries(principal, listOptions(filters, 0));
  // Nothing matches: the team has no visible entry at all, or the filters match none of them.
  const empty =
    first.total === 0 &&
    (!isFiltered(filters) || (await listEntries(principal, { limit: 1 })).total === 0);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{messages.entriesTitle}</h1>
      {empty ? (
        <div>
          <p className="text-text-muted">{messages.noEntries}</p>
          <a href="/new-entry" className={linkClass}>
            {messages.newEntryLink}
          </a>
        </div>
      ) : (
        <>
          <EntryFilters filters={filters} />
          {first.total === 0 ? (
            <div>
              <p className="text-text-muted">{messages.noEntryMatches}</p>
              <a href="/" className={linkClass}>
                {messages.clearFilters}
              </a>
            </div>
          ) : (
            <EntryResults key={listHref(filters)} filters={filters} first={first} />
          )}
        </>
      )}
      {params.deleted ? <EntryToast message={messages.entryDeleted} /> : null}
    </div>
  );
}
