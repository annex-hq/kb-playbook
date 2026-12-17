-- Entries of proven practices, and their append-only history. A history line outlives its entry: no foreign key to `entries`, and no field value.
-- Timestamps have millisecond precision, so that a value read in JavaScript equals the stored one.
CREATE TABLE "entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL UNIQUE CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  "author_id" uuid NOT NULL REFERENCES "users" ("id"),
  "private" boolean NOT NULL,
  "status" text NOT NULL CHECK ("status" IN ('draft', 'active', 'deprecated')),
  "title" text NOT NULL,
  "summary" text NOT NULL,
  "tags" text[] NOT NULL,
  "applies_when" text NOT NULL,
  "not_applies_when" text,
  "rule" text NOT NULL,
  "rationale" text NOT NULL,
  "alternatives" text,
  "body" text,
  "verified_at" timestamp (3) with time zone NOT NULL,
  "created_at" timestamp (3) with time zone NOT NULL,
  "updated_at" timestamp (3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entry_history" (
  "id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "entry_id" uuid NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users" ("id"),
  "action" text NOT NULL CHECK ("action" IN ('create', 'update', 'delete')),
  "fields" text[] NOT NULL,
  "created_at" timestamp (3) with time zone NOT NULL
);
