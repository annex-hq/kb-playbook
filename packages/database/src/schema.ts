import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/** Fixed-window counters of the rate limiter, one row per key. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
});

/** Product identity of a member. Holds no login and no secret. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  displayName: text("display_name").notNull(),
  profile: text("profile", { enum: ["member", "admin"] }).notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Login and password hash of a user. */
export const authCredentials = pgTable("auth_credentials", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  login: text("login").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
});

/** Sessions, keyed by the SHA-256 (hex) of the opaque cookie token. */
export const authSessions = pgTable("auth_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Personal API tokens, keyed by id; only the SHA-256 (hex) of the token is stored. */
export const authTokens = pgTable("auth_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  scope: text("scope", { enum: ["full_access", "read_only"] }).notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

/** Single-use invitations, keyed by id; only the SHA-256 (hex) of the link token is stored. */
export const authInvitations = pgTable("auth_invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  profile: text("profile", { enum: ["member", "admin"] }).notNull(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  usedAt: timestamp("used_at", { withTimezone: true }),
  usedBy: uuid("used_by").references(() => users.id),
});

/** Journal of authentication events. No foreign key, no secret. */
export const authEvents = pgTable("auth_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(),
  userId: uuid("user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Settings an admin can change. A key without a row has its default in code. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/** Millisecond precision: a value read in JavaScript equals the stored one. */
const instant = (name: string) => timestamp(name, { withTimezone: true, precision: 3 }).notNull();

/** Proven practices. */
export const entries = pgTable("entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  authorId: uuid("author_id")
    .notNull()
    .references(() => users.id),
  private: boolean("private").notNull(),
  status: text("status", { enum: ["draft", "active", "deprecated"] }).notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  tags: text("tags").array().notNull(),
  appliesWhen: text("applies_when").notNull(),
  notAppliesWhen: text("not_applies_when"),
  rule: text("rule").notNull(),
  rationale: text("rationale").notNull(),
  alternatives: text("alternatives"),
  body: text("body"),
  verifiedAt: instant("verified_at"),
  createdAt: instant("created_at"),
  updatedAt: instant("updated_at"),
});

/** Append-only history of the entries: who did what, on which fields, when. No field value. */
export const entryHistory = pgTable("entry_history", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  /** No foreign key: lines survive the deletion of their entry. */
  entryId: uuid("entry_id").notNull(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  action: text("action", { enum: ["create", "update", "delete"] }).notNull(),
  fields: text("fields").array().notNull(),
  createdAt: instant("created_at"),
});
