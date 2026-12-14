-- Users and authentication. `users` holds the product identity and no secret; every authentication table is prefixed `auth_`.
CREATE TABLE "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "display_name" text NOT NULL CHECK ("display_name" = btrim("display_name") AND char_length("display_name") BETWEEN 1 AND 60),
  "profile" text NOT NULL CHECK ("profile" IN ('member', 'admin')),
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "users_display_name_unique" ON "users" (lower("display_name"));
--> statement-breakpoint
CREATE TABLE "auth_credentials" (
  "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "login" text NOT NULL UNIQUE CHECK ("login" ~ '^[a-z0-9._-]{3,40}$'),
  "password_hash" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
  "token_hash" text PRIMARY KEY NOT NULL CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions" ("user_id");
--> statement-breakpoint
-- Journal of authentication events: no foreign key, no secret.
CREATE TABLE "auth_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "kind" text NOT NULL,
  "user_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
