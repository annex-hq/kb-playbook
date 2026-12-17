# Entries

An entry is one proven practice. Every read and write goes through `packages/knowledge`, which applies the input rules, the rights and the history. Tables `entries` and `entry_history` (see [persistence.md](persistence.md)).

## Services

`createEntry(principal, input)`, `getEntry(principal, slug)`, `getEntryForEdit(principal, slug)` (the entry and `canMakePrivate`), `updateEntry(principal, slug, input)`, `verifyEntry(principal, slug)`, `deleteEntry(principal, slug)` and `listEntries(principal)` (by title, A to Z). `createKnowledge({ db, clock })` builds them on a given database; the exported functions use the application database. Every write (`createEntry`, `updateEntry`, `verifyEntry`, `deleteEntry`) changes the entry and adds its history line in one transaction.

`updateEntry` replaces every field but the slug; its input states `private`, `status` and `expectedUpdatedAt`, the `updatedAt` last read. The entry row is locked while it is compared and written, so of two saves from the same version one is refused. An input that changes nothing after normalisation writes nothing: `updatedAt` does not move and there is no history line. A real change gives an `updatedAt` strictly later than the previous one. `verifiedAt` stays.

`verifyEntry` sets `verifiedAt` to now and changes nothing else, `updatedAt` included. `deleteEntry` removes the entry for good; its slug is free again, and an entry reusing it has a new id, so a new history. Neither takes `expectedUpdatedAt`: both apply to the entry as it is, whatever version the caller read.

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

A private entry is visible to its author only; any other entry is visible to every signed-in member. Whoever sees an entry may edit, verify and delete it (with a `read_only` token, none of the three); only the original author may set `private` to true on a non-private one. An admin has no extra right. An impersonating principal has the rights of the member it acts as. The private entries of a deactivated author are visible to no one; their other entries stay, under their name. The original author never changes.

## Fields

Limits are in `src/rules.ts`, counted in code points, a line break being one.

| Field                             | Rule                                                                                                      |
| --------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `title`, `summary`, `appliesWhen` | Required; 200, 300, 500 characters.                                                                       |
| `rule`, `rationale`               | Required, Markdown; 5,000 characters.                                                                     |
| `notAppliesWhen`                  | Optional; 500 characters.                                                                                 |
| `alternatives`, `body`            | Optional, Markdown; 5,000 and 20,000 characters.                                                          |
| `slug`                            | 120 characters; lowercase letters, digits and single hyphens, none at either end; unique; never editable. |
| `tags`                            | Up to 10 of 40 characters, in the form of a slug.                                                         |
| `status`                          | `draft` (default), `active`, `deprecated` (shown as Obsolete).                                            |
| `private`                         | `true` by default; independent of the status.                                                             |

Required texts are stored trimmed, blank optional texts as `null`, line breaks as LF. An empty slug is derived from the title: accents removed, `đ`, `œ`, `æ`, `ß` written `d`, `oe`, `ae`, `ss`, lowercase, each run of other characters as one hyphen, cut to 120. Tags are trimmed and lowercased, empty ones ignored, duplicates removed. `verifiedAt` is the creation date until the entry is marked as verified.

## History

`entry_history` is append-only and keeps who, the action, the names of the changed fields and the date, never a value. A line has no foreign key to its entry. A creation writes one `create` line with no field name; an update writes one `update` line naming the changed fields; a verification writes one `update` line naming `verifiedAt`; a deletion writes one `delete` line with no field name, and the earlier lines stay; a refused write or an unchanged save writes none.

## Screens

- `/` lists the visible entries (title and summary), or says "No entries yet" with a New entry link. After a deletion it shows the toast "Entry deleted" (`?deleted=1`).
- `/new-entry`: the form (`app/(app)/entries/EntryForm.tsx`) shows every field, required ones first. The slug follows the title until the member edits it. Rule, Rationale, Alternatives and Body have Write and Preview tabs (`components/MarkdownField.tsx`): the preview renders as the entry page does, and the text is submitted whichever tab is shown. Errors keep the typed values, show a summary banner and field messages, and move focus to the first field in error, back on its Write tab. Success opens the entry page with the toast "Entry created" (the `?created=1` flag, removed from the address once read). While the form differs from what it loaded, leaving warns (`components/LeaveWarning.tsx`): the browser's prompt on close and reload, a "Leave without saving?" confirmation on a link of the page and on Sign out. A successful save does not warn. The browser's Back button between two screens of the application is not intercepted.
- `/entries/<slug>`: title, status and Private badges, owner, last verification date and the non-empty text sections. Rule, Rationale, Alternatives and Body are rendered as GitHub Flavored Markdown (see [security.md](security.md)), their headings below the field's; wide tables and code blocks scroll on their own. Applies when and Not applies when are plain text with their line breaks. A missing or hidden entry shows "Entry not found". From 181 days without verification, on any status, it shows "Not verified for N days" with a warning icon. Its actions (`EntryActions.tsx`) are inline from 640 px and in a "⋯" menu ("More actions") below, which closes with Escape, giving focus back to its button, or when the member points or tabs elsewhere: Edit opens the edit page; Mark as verified asks nothing and shows the toast "Entry marked as verified" (`?verified=1`); Delete asks to confirm in a dialog that repeats the title, then opens `/`. Verify or Delete on an entry gone meanwhile shows "Entry not found".
- `/entries/<slug>/edit`: the same form, filled with the stored values, with its preview and unsaved warning. The slug is read-only, with a padlock and "Cannot be changed". For a non-author of a non-private entry the Private switch is disabled, with "Only the original author can make this entry private". Success, also without a change, opens the entry page with the toast "Entry saved" (`?saved=1`). A refused save keeps the typed values: field errors as at creation; "Entry not found" when the entry was deleted or became private to someone else; on a stale form, "This entry was changed by someone else. Reload it and retry." with a Reload button, which reloads without the warning. The action revalidates nothing, so a refusal does not render the page again. A missing or hidden entry shows the entry page's "Entry not found".
