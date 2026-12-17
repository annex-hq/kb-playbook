import {
  AuthenticationError,
  ForbiddenError,
  type Member,
  NotFoundError,
  type Principal,
  requireMember,
} from "@annex-hq/auth";
import { entries, entryHistory, users } from "@annex-hq/database";
import { and, eq, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { ConflictError } from "./errors.ts";
import { type EntryInput, parseEntry } from "./input.ts";
import type { EntryStatus } from "./rules.ts";

export type Entry = typeof entries.$inferSelect & {
  /** Current display name of the original author. */
  authorName: string;
};

/** What the list of entries shows of one. */
export type EntrySummary = {
  slug: string;
  title: string;
  summary: string;
  status: EntryStatus;
  private: boolean;
};

type Dependencies = {
  db: PgDatabase<PgQueryResultHKT>;
  clock?: () => Date;
};

const byTitle = new Intl.Collator("en");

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

  /** The visible entry of `slug`; a missing one and a hidden one give the same `NotFoundError`. */
  async function getEntry(principal: Principal, slug: string): Promise<Entry> {
    const member = await requireReader(principal);
    const [row] = await db
      .select({ entry: entries, authorName: users.displayName })
      .from(entries)
      .innerJoin(users, eq(users.id, entries.authorId))
      .where(and(eq(entries.slug, slug), visibleTo(member)));
    if (!row) throw new NotFoundError("Entry not found");
    return { ...row.entry, authorName: row.authorName };
  }

  /** The entries the caller may see, by title, A to Z. */
  async function listEntries(principal: Principal): Promise<EntrySummary[]> {
    const member = await requireReader(principal);
    const rows = await db
      .select({
        slug: entries.slug,
        title: entries.title,
        summary: entries.summary,
        status: entries.status,
        private: entries.private,
      })
      .from(entries)
      .where(visibleTo(member));
    // Sorted here: the order must not depend on the collation of the database.
    return rows.sort(
      (a, b) => byTitle.compare(a.title, b.title) || byTitle.compare(a.slug, b.slug),
    );
  }

  return { createEntry, getEntry, listEntries };
}
