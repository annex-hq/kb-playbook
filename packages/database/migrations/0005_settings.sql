-- Settings an admin can change, one row per setting that was changed. A key without a row has its default in code.
CREATE TABLE "settings" (
  "key" text PRIMARY KEY NOT NULL,
  "value" jsonb NOT NULL
);
