-- Single-use invitations: only the SHA-256 of a link token is stored, never the token. A used or revoked invitation keeps its row.
CREATE TABLE "auth_invitations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "token_hash" text NOT NULL UNIQUE CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  "profile" text NOT NULL CHECK ("profile" IN ('member', 'admin')),
  "created_by" uuid NOT NULL REFERENCES "users" ("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  "used_at" timestamp with time zone,
  "used_by" uuid REFERENCES "users" ("id")
);
