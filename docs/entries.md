# Entries

`packages/knowledge` holds every read and write of entries; each service takes the `Principal` first and applies visibility, permissions and history. A private entry is visible, editable and deletable by its author only; any other entry by every signed-in member. Only the original author can make an entry private. A missing and a non-visible entry give the same answer. Writes are refused to anonymous callers, deactivated members and `read_only` tokens.

Fields and limits: `slug` (120, stable, unique), `title` (200), `summary` (300), `tags` (10 of 40), `appliesWhen` (500), `notAppliesWhen` (500), `rule` and `rationale` (5,000), `alternatives` (5,000), `body` (20,000), `status` (`draft`, `active`, `deprecated`), `private`, `verifiedAt`.

An edit is refused when the entry changed since it was read; verification and deletion are not. An unchanged save writes nothing. Each write adds one line to an append-only history that keeps field names, never values. An entry is flagged not verified after 180 days, a constant.

Markdown is GitHub Flavored Markdown; raw HTML is ignored, `javascript:` and `data:` links are neutralised, external images are shown as links. A text nested too deep (quotes, lists, emphasis: more than 100 levels of its syntax tree, where each list level counts twice) is shown as plain text, as written, and so is a paragraph with more than 500 `[` and `*` characters, which the parser would take seconds to render.

Screens: `/` (the visible entries, with search and filters), `/new-entry`, `/entries/<slug>`, `/entries/<slug>/edit`, `/entries/<slug>/history`.

An entry is one proven practice. Its tables are `entries` and `entry_history` (see [persistence.md](persistence.md)); Markdown rendering is detailed in [security.md](security.md).

## Services

`createEntry(principal, input)`, `getEntry(principal, slug)`, `getEntryForEdit(principal, slug)` (the entry and `canMakePrivate`), `updateEntry(principal, slug, input)`, `verifyEntry(principal, slug)`, `deleteEntry(principal, slug)`, `listEntries(principal, options?)` and `getEntryHistory(principal, slug, cursor?)`. `createKnowledge({ db, clock })` builds them on a given database; the exported functions use the application database. `listEntries` returns the entries the caller may see: `{ items, total, limit, offset }`. Default `limit` 100, capped at 200 (a larger value is lowered), default `offset` 0; a non-integer, a `limit` below 1 or a negative `offset` throws a `ValidationError`. Each item is `slug`, `title`, `summary`, `tags`, `status`, `private`, `updatedAt`, `verifiedAt`, `authorName` (no `rule`, `rationale` or `body`). Filters combine with AND: `status`; one `tag` (exact, case-insensitive); `query` (split on whitespace, every word a case-insensitive substring of slug, title, summary, `appliesWhen`, `rule`, `body` or a tag; `%` and `_` are ordinary text); `notVerifiedSinceDays` (only entries whose `verifiedAt` is more than N whole days old). Default order is title ascending then slug; with `notVerifiedSinceDays` and no `sort`, the order is by `verifiedAt`, oldest first (`order: "desc"` turns it round). `sort` is `title`, `status` (`draft`, `active`, `deprecated`) or `updatedAt`, `order` `asc` or `desc`; ties fall back to title then slug. An unknown `status`, `sort` or `order`, or a `notVerifiedSinceDays` that is not a non-negative integer, throws a `ValidationError` too, one that names every invalid field; NUL characters are dropped from `query` and `tag`; a blank `query` or `tag` filters nothing. Visibility is applied here, on every query, search included.

Consult reads call `listEntries` and `getEntry` with `activeOnly: true`: only `active` entries the caller may see. The consult index omits `authorName`.

`/` is that list: search, filters, cards, "Load more".

Every write (`createEntry`, `updateEntry`, `verifyEntry`, `deleteEntry`) changes the entry and adds its history line in one transaction.

`updateEntry` replaces every field but the slug; its input states `private`, `status` and `expectedUpdatedAt`, the `updatedAt` last read. The entry row is locked while it is compared and written, so of two saves from the same version one is refused. An input that changes nothing after normalisation writes nothing: `updatedAt` does not move and there is no history line. A real change gives an `updatedAt` strictly later than the previous one. `verifiedAt` stays.

`getEntryHistory` gives `lines`, most recent first, each with its `id`, date, the member's current display name, action and changed field names, and `hasMore`. A page holds at most 100 lines; `cursor` is the `id` of the last line received. It follows the current visibility of the entry, so once an entry is shared the lines written while it was private show too. A `read_only` token reads what its member sees.

`verifyEntry` sets `verifiedAt` to now and changes nothing else, `updatedAt` included. `deleteEntry` removes the entry for good; its slug is free again. Neither takes `expectedUpdatedAt`: both apply to the entry as it is, whatever version the caller read.

`getEntry` and `getEntryForEdit` give `notVerifiedDays`: the whole 24-hour periods since `verifiedAt` once there are more than 180 (a constant), else `null`.

| Error                                        | When                                                                    |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| `AuthenticationError`                        | Anonymous caller, or a member whose stored account is deactivated.      |
| `ForbiddenError`                             | A `read_only` token writes, or a non-author makes an entry private.     |
| `EntryValidationError` (a `ValidationError`) | Invalid input; `problems` gives the broken rule of every invalid field. |
| `ConflictError` (`slug_taken`)               | The slug is used by any entry, visible or not.                          |
| `ConflictError` (`entry_changed`)            | The entry changed since `expectedUpdatedAt`, even if nothing differs.   |
| `NotFoundError`                              | No entry of that slug, or one the caller may not see: the same answer.  |

## Rights

Whoever sees an entry may edit, verify and delete it (with a `read_only` token, none of the three). An admin has no extra right. An impersonating principal has the rights of the member it acts as. The private entries of a deactivated author are visible to no one; their other entries stay, under their name. The original author never changes.

## Fields

Limits are in `src/rules.ts`, counted in code points, a line break being one.

| Field                             | Rule                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------- |
| `title`, `summary`, `appliesWhen` | Required.                                                                         |
| `rule`, `rationale`               | Required, Markdown.                                                               |
| `notAppliesWhen`                  | Optional.                                                                         |
| `alternatives`, `body`            | Optional, Markdown.                                                               |
| `slug`                            | Lowercase letters, digits and single hyphens, none at either end; never editable. |
| `tags`                            | In the form of a slug.                                                            |
| `status`                          | `draft` (default); `deprecated` is shown as Obsolete.                             |
| `private`                         | `true` by default; independent of the status.                                     |

Required texts are stored trimmed, blank optional texts as `null`, line breaks as LF. An empty slug is derived from the title: accents removed, `đ`, `œ`, `æ`, `ß` written `d`, `oe`, `ae`, `ss`, lowercase, each run of other characters as one hyphen, cut to 120. Tags are trimmed and lowercased, empty ones ignored, duplicates removed. `verifiedAt` is the creation date until the entry is marked as verified.

## History

A line of `entry_history` keeps who, the action, the names of the changed fields and the date. It has no foreign key to its entry. A creation writes one `create` line with no field name; an update writes one `update` line naming the changed fields; a verification writes one `update` line naming `verifiedAt`; a deletion writes one `delete` line with no field name, and the earlier lines stay; a refused write writes none. An entry reusing the slug of a deleted one has a new id, so a new history.

## Screens

- `/` (`app/(app)/page.tsx`) resolves the principal once and calls `listEntries` with pages of 100; it applies no right. Each entry is a card: full title (a link to the entry), summary on two lines, status badge, Private badge when private, owner, update date and tags; two columns from 1024 px. The search field is always shown and applies the typed words after a 300 ms pause; the tag field too. The controls show what was chosen while its list loads. Status, tag, the switch "Not verified for more than 180 days" (`notVerifiedSinceDays: 180`), Sort by (Default, Title, Status, Last modified) and Order are one row from 1024 px and, below, a "Filters" disclosure in the page that counts the active filters (status, tag, switch). Matched words are marked in the title and summary as text, never as HTML; a match only in another field lists the card unmarked. "<shown> of <total>" is announced (`aria-live="polite"`). "Load more" appends the next 100 through `loadEntriesAction` (`entries/actions.ts`); a failure keeps the cards and shows a banner with "Retry". The query string carries `q`, `status`, `tag`, `notVerified=1`, `sort=title|status|updatedAt` and `order=asc|desc` (`list-params.ts`), never the offset: an invalid value is ignored and the others apply, and a shared address shows the first page. With no visible entry at all it says "No entries yet" with a New entry link; when the filters match none of the visible entries, "No entry matches" with "Clear filters", a link to `/` that empties the search and drops the appended pages. After a deletion it shows the toast "Entry deleted" (`?deleted=1`).
- `/new-entry`: the form (`app/(app)/entries/EntryForm.tsx`) shows every field, required ones first. The slug follows the title until the member edits it. Rule, Rationale, Alternatives and Body have Write and Preview tabs (`components/MarkdownField.tsx`): the preview renders as the entry page does, and the text is submitted whichever tab is shown. Errors keep the typed values, show a summary banner and field messages, and move focus to the first field in error, back on its Write tab. Success opens the entry page with the toast "Entry created" (the `?created=1` flag, removed from the address once read). While the form differs from what it loaded, leaving warns (`components/LeaveWarning.tsx`): the browser's prompt on close and reload, a "Leave without saving?" confirmation on a link of the page and on Sign out. A save that fails (network down, server error) keeps the form and its values, with a banner saying to try again; the warning stays. A successful save does not warn. The browser's Back button between two screens of the application is not intercepted.
- `/entries/<slug>`: title, status and Private badges, owner, last verification date and the non-empty text sections. Rule, Rationale, Alternatives and Body are rendered as GitHub Flavored Markdown (see [security.md](security.md)), their headings below the field's; wide tables and code blocks scroll on their own. Applies when and Not applies when are plain text with their line breaks. A missing or hidden entry shows "Entry not found". From 181 days without verification, on any status, it shows "Not verified for N days" with a warning icon. Its actions (`EntryActions.tsx`) are inline from 640 px and in a "⋯" menu ("More actions") below, which closes with Escape, giving focus back to its button, or when the member points or tabs elsewhere: Edit opens the edit page; History opens the history page; Mark as verified asks nothing and shows the toast "Entry marked as verified" (`?verified=1`); Delete asks to confirm in a dialog that repeats the title, then opens `/`. Verify or Delete on an entry gone meanwhile shows "Entry not found".
- `/entries/<slug>/edit`: the same form, filled with the stored values, with its preview and unsaved warning. The slug is read-only, with a padlock and "Cannot be changed". For a non-author of a non-private entry the Private switch is disabled, with "Only the original author can make this entry private". Success, also without a change, opens the entry page with the toast "Entry saved" (`?saved=1`). A refused save keeps the typed values: field errors as at creation; "Entry not found" when the entry was deleted or became private to someone else; on a stale form, "This entry was changed by someone else. Reload it and retry." with a Reload button, which reloads without the warning. The action revalidates nothing, so a refusal does not render the page again. A missing or hidden entry shows the entry page's "Entry not found".
- `/entries/<slug>/history`: read-only, a link back to the entry, then one line per write, most recent first: date and time (UTC), the member's display name, the action and the changed fields under their form labels (`verifiedAt` as "Last verified"). 100 lines, then "Load more" while older ones follow. A failure to read the history, at first or on "Load more", shows a banner with "Retry". A missing, hidden or deleted entry shows "Entry not found", also when it becomes so before "Load more".

## Tests

`packages/knowledge/src/feature.test.ts` runs the scenarios of the entries on the services (`createTestKnowledge`), and `apps/web/src/app/(app)/entries/entries.feature.test.tsx` runs them on the screens, through the form actions and the services on the same test database, with axe. See [testing.md](testing.md).
