import {
  AuthenticationError,
  ForbiddenError,
  type Member,
  NotFoundError,
  type Principal,
  requireMember,
} from "@annex-hq/auth";
import { entries, entryHistory, users } from "@annex-hq/database";
import { and, arrayContains, desc, eq, ilike, lt, lte, or, type SQL, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { ConflictError } from "./errors.ts";
import type { GetEntryOptions } from "./get-options.ts";
import { type EntryInput, parseEntry, type UpdateEntryInput } from "./input.ts";
import {
  type ListEntriesOptions,
  type ListEntriesQuery,
  parseListEntriesOptions,
} from "./list-options.ts";
import { ENTRY_STATUSES, type EntryStatus } from "./rules.ts";

export type Entry = typeof entries.$inferSelect & {
  /** Current display name of the original author. */
  authorName: string;
  /** Whole days since the last verification once there are more than 180 of them, else `null`. */
  notVerifiedDays: number | null;
};

/** An entry with what its form needs to know about the caller. */
export type EditableEntry = Entry & {
  /** Whether the caller may set `private` to true, or keep it so. */
  canMakePrivate: boolean;
};

/** One index item of `listEntries` (R5): no `rule`, `rationale` or `body`. */
export type EntrySummary = {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  status: EntryStatus;
  private: boolean;
  updatedAt: Date;
  verifiedAt: Date;
  authorName: string;
};

/** One consult index item (R9): the list fields without `authorName`. */
export type ConsultEntryIndexItem = Omit<EntrySummary, "authorName">;

export function toConsultIndexItem(entry: EntrySummary): ConsultEntryIndexItem {
  const { authorName: _author, ...item } = entry;
  return item;
}

/** One consult get item (R9): index fields, full entry text, `category` stubbed; no owner or history. */
export type ConsultEntryGetItem = ConsultEntryIndexItem & {
  category: null;
  appliesWhen: string;
  notAppliesWhen: string | null;
  rule: string;
  rationale: string;
  alternatives: string | null;
  body: string | null;
  createdAt: Date;
};

export function toConsultGetItem(entry: Entry): ConsultEntryGetItem {
  const {
    authorName: _author,
    notVerifiedDays: _days,
    id: _id,
    authorId: _authorId,
    ...fields
  } = entry;
  return { ...fields, category: null };
}

export type EntryListPage = {
  items: EntrySummary[];
  total: number;
  limit: number;
  offset: number;
};

/** One write of an entry: who, what, which fields, when. */
export type HistoryLine = {
  id: number;
  createdAt: Date;
  /** Current display name of the member who wrote. */
  userName: string;
  action: (typeof entryHistory.$inferSelect)["action"];
  /** Names of the changed fields. */
  fields: string[];
};

export type HistoryPage = {
  lines: HistoryLine[];
  /** Whether older lines follow the last one. */
  hasMore: boolean;
};

type Dependencies = {
  db: PgDatabase<PgQueryResultHKT>;
  clock?: () => Date;
};

const byTitle = new Intl.Collator("en");

/** Days after its last verification during which an entry counts as verified. */
const VERIFICATION_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Lines of one page of a history. */
const HISTORY_PAGE_SIZE = 100;

function isSlugTaken(error: unknown): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    const { code, constraint } = current as { code?: string; constraint?: string };
    if (code === "23505") return constraint === "entries_slug_key";
  }
  return false;
}

/** The entries `member` may see: every shared one and their own private ones, whatever their profile. */
const visibleTo = (member: Member) =>
  or(eq(entries.private, false), eq(entries.authorId, member.userId));

/** `%`, `_` and the escape character itself as ordinary text in an `ILIKE` pattern. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** Fields a word of `listEntries` is searched in, besides the tags. */
const SEARCHED = [
  entries.slug,
  entries.title,
  entries.summary,
  entries.appliesWhen,
  entries.rule,
  entries.body,
];

/** `word` as a case-insensitive substring of a searched field or of a tag. */
function containsWord(word: string): SQL | undefined {
  const pattern = `%${escapeLike(word)}%`;
  // A word holds no whitespace, so it cannot span two tags joined by a space.
  return or(
    ...SEARCHED.map((field) => ilike(field, pattern)),
    ilike(sql`array_to_string(${entries.tags}, ' ')`, pattern),
  );
}

type Sortable = Pick<EntrySummary, "title" | "status" | "updatedAt" | "verifiedAt">;

/** The ascending comparison of each order of `listEntries`. */
const LIST_ORDER: Record<ListEntriesQuery["sort"], (a: Sortable, b: Sortable) => number> = {
  title: (a, b) => byTitle.compare(a.title, b.title),
  status: (a, b) => ENTRY_STATUSES.indexOf(a.status) - ENTRY_STATUSES.indexOf(b.status),
  updatedAt: (a, b) => a.updatedAt.getTime() - b.updatedAt.getTime(),
  verifiedAt: (a, b) => a.verifiedAt.getTime() - b.verifiedAt.getTime(),
};

/** Only the original author can make a non-private entry private. */
const canMakePrivate = (member: Member, entry: { private: boolean; authorId: string }) =>
  entry.private || entry.authorId === member.userId;

export function createKnowledge({ db, clock = () => new Date() }: Dependencies) {
  /** The member of the principal, whose stored account must be active. */
  async function requireReader(principal: Principal): Promise<Member> {
    const member = requireMember(principal);
    const [user] = await db
      .select({ active: users.active })
      .from(users)
      .where(eq(users.id, member.userId));
    if (!user?.active) throw new AuthenticationError();
    return member;
  }

  /** A reader that may write: a `read_only` token may not. */
  async function requireWriter(principal: Principal): Promise<Member> {
    const member = await requireReader(principal);
    if (
      principal.kind === "member" &&
      principal.credential.kind === "token" &&
      principal.credential.scope === "read_only"
    ) {
      throw new ForbiddenError("A read-only token cannot write");
    }
    return member;
  }

  /** Creates an entry of the caller and its `create` history line. */
  async function createEntry(principal: Principal, input: EntryInput): Promise<{ slug: string }> {
    const member = await requireWriter(principal);
    const values = parseEntry(input);
    const now = clock();
    try {
      await db.transaction(async (tx) => {
        const [entry] = await tx
          .insert(entries)
          .values({
            ...values,
            authorId: member.userId,
            verifiedAt: now,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: entries.id });
        if (!entry) throw new Error("entries insert returned no row");
        await tx.insert(entryHistory).values({
          entryId: entry.id,
          userId: member.userId,
          action: "create",
          fields: [],
          createdAt: now,
        });
      });
    } catch (error) {
      if (isSlugTaken(error)) throw new ConflictError("slug_taken", "This slug is already used");
      throw error;
    }
    return { slug: values.slug };
  }

  async function readEntry(member: Member, slug: string): Promise<Entry> {
    const [row] = await db
      .select({ entry: entries, authorName: users.displayName })
      .from(entries)
      .innerJoin(users, eq(users.id, entries.authorId))
      .where(and(eq(entries.slug, slug), visibleTo(member)));
    if (!row) throw new NotFoundError("Entry not found");
    const days = Math.floor((clock().getTime() - row.entry.verifiedAt.getTime()) / DAY_MS);
    return {
      ...row.entry,
      authorName: row.authorName,
      notVerifiedDays: days > VERIFICATION_DAYS ? days : null,
    };
  }

  /**
   * The visible entry of `slug`; a missing one and a hidden one give the same `NotFoundError`. With
   * `activeOnly`, draft and deprecated entries give that answer too.
   */
  async function getEntry(
    principal: Principal,
    slug: string,
    options?: GetEntryOptions,
  ): Promise<Entry> {
    const entry = await readEntry(await requireReader(principal), slug);
    if (options?.activeOnly === true && entry.status !== "active") {
      throw new NotFoundError("Entry not found");
    }
    return entry;
  }

  /** `getEntry` for the edit form, with what the caller may change. */
  async function getEntryForEdit(principal: Principal, slug: string): Promise<EditableEntry> {
    const member = await requireReader(principal);
    const entry = await readEntry(member, slug);
    return { ...entry, canMakePrivate: canMakePrivate(member, entry) };
  }

  /**
   * The history of a visible entry, most recent first: at most 100 lines, those older than the line
   * `cursor` when given. It follows the current visibility of the entry, whatever it was when a line
   * was written.
   */
  async function getEntryHistory(
    principal: Principal,
    slug: string,
    cursor?: number,
  ): Promise<HistoryPage> {
    const member = await requireReader(principal);
    const [entry] = await db
      .select({ id: entries.id })
      .from(entries)
      .where(and(eq(entries.slug, slug), visibleTo(member)));
    if (!entry) throw new NotFoundError("Entry not found");
    // By id, the order of writing: unique, so a page neither repeats nor skips a line.
    const rows = await db
      .select({
        id: entryHistory.id,
        createdAt: entryHistory.createdAt,
        userName: users.displayName,
        action: entryHistory.action,
        fields: entryHistory.fields,
      })
      .from(entryHistory)
      .innerJoin(users, eq(users.id, entryHistory.userId))
      .where(
        and(
          eq(entryHistory.entryId, entry.id),
          cursor === undefined ? undefined : lt(entryHistory.id, cursor),
        ),
      )
      .orderBy(desc(entryHistory.id))
      .limit(HISTORY_PAGE_SIZE + 1);
    return { lines: rows.slice(0, HISTORY_PAGE_SIZE), hasMore: rows.length > HISTORY_PAGE_SIZE };
  }

  /**
   * Replaces the fields of a visible entry and writes its `update` history line, naming the changed
   * fields. Refused with `entry_changed` when the entry moved since `expectedUpdatedAt`. An input
   * that changes nothing writes nothing.
   */
  async function updateEntry(
    principal: Principal,
    slug: string,
    { expectedUpdatedAt, ...input }: UpdateEntryInput,
  ): Promise<{ slug: string }> {
    const member = await requireWriter(principal);
    await db.transaction(async (tx) => {
      // Locked until the commit: a concurrent update reads this one's result, then is stale.
      const [entry] = await tx
        .select()
        .from(entries)
        .where(and(eq(entries.slug, slug), visibleTo(member)))
        .for("update");
      if (!entry) throw new NotFoundError("Entry not found");
      if (entry.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
        throw new ConflictError(
          "entry_changed",
          "This entry was changed by someone else. Reload it and retry.",
        );
      }
      const { slug: _, ...values } = parseEntry({ ...input, slug: entry.slug });
      if (values.private && !canMakePrivate(member, entry)) {
        throw new ForbiddenError("Only the original author can make this entry private");
      }
      const fields = (Object.keys(values) as (keyof typeof values)[]).filter(
        (field) => JSON.stringify(values[field]) !== JSON.stringify(entry[field]),
      );
      if (fields.length === 0) return;
      // Later than the previous one even within the same millisecond.
      const updatedAt = new Date(Math.max(clock().getTime(), entry.updatedAt.getTime() + 1));
      await tx
        .update(entries)
        .set({ ...values, updatedAt })
        .where(eq(entries.id, entry.id));
      await tx.insert(entryHistory).values({
        entryId: entry.id,
        userId: member.userId,
        action: "update",
        fields,
        createdAt: updatedAt,
      });
    });
    return { slug };
  }

  /**
   * Marks a visible entry as verified now and writes its `update` history line. Nothing else moves,
   * `updatedAt` included, so it applies whatever version the caller last read.
   */
  async function verifyEntry(principal: Principal, slug: string): Promise<void> {
    const member = await requireWriter(principal);
    const now = clock();
    await db.transaction(async (tx) => {
      const [entry] = await tx
        .update(entries)
        .set({ verifiedAt: now })
        .where(and(eq(entries.slug, slug), visibleTo(member)))
        .returning({ id: entries.id });
      if (!entry) throw new NotFoundError("Entry not found");
      await tx.insert(entryHistory).values({
        entryId: entry.id,
        userId: member.userId,
        action: "update",
        fields: ["verifiedAt"],
        createdAt: now,
      });
    });
  }

  /** Deletes a visible entry for good and writes its `delete` history line; earlier lines stay. */
  async function deleteEntry(principal: Principal, slug: string): Promise<void> {
    const member = await requireWriter(principal);
    await db.transaction(async (tx) => {
      const [entry] = await tx
        .delete(entries)
        .where(and(eq(entries.slug, slug), visibleTo(member)))
        .returning({ id: entries.id });
      if (!entry) throw new NotFoundError("Entry not found");
      await tx.insert(entryHistory).values({
        entryId: entry.id,
        userId: member.userId,
        action: "delete",
        fields: [],
        createdAt: clock(),
      });
    });
  }

  /**
   * The entries the caller may see that match every filter given, in the order asked (title A–Z by
   * default, then slug), as one page.
   */
  async function listEntries(
    principal: Principal,
    options?: ListEntriesOptions,
  ): Promise<EntryListPage> {
    const member = await requireReader(principal);
    const query = parseListEntriesOptions(options);
    const { limit, offset } = query;
    const rows = await db
      .select({
        slug: entries.slug,
        title: entries.title,
        summary: entries.summary,
        tags: entries.tags,
        status: entries.status,
        private: entries.private,
        updatedAt: entries.updatedAt,
        verifiedAt: entries.verifiedAt,
        authorName: users.displayName,
      })
      .from(entries)
      .innerJoin(users, eq(users.id, entries.authorId))
      .where(
        and(
          visibleTo(member),
          ...query.words.map(containsWord),
          query.activeOnly
            ? eq(entries.status, "active")
            : query.status === undefined
              ? undefined
              : eq(entries.status, query.status),
          query.tag === undefined ? undefined : arrayContains(entries.tags, [query.tag]),
          query.notVerifiedSinceDays === undefined
            ? undefined
            : // More than N whole days, as `notVerifiedDays` counts them.
              lte(
                entries.verifiedAt,
                new Date(clock().getTime() - (query.notVerifiedSinceDays + 1) * DAY_MS),
              ),
        ),
      );
    // Sorted here: the order must not depend on the collation of the database.
    const compare = LIST_ORDER[query.sort];
    const direction = query.order === "asc" ? 1 : -1;
    rows.sort(
      (a, b) =>
        direction * compare(a, b) ||
        byTitle.compare(a.title, b.title) ||
        byTitle.compare(a.slug, b.slug),
    );
    return { items: rows.slice(offset, offset + limit), total: rows.length, limit, offset };
  }

  return {
    createEntry,
    deleteEntry,
    getEntry,
    getEntryForEdit,
    getEntryHistory,
    listEntries,
    updateEntry,
    verifyEntry,
  };
}
