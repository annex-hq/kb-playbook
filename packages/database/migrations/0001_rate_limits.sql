-- Fixed-window counters of the rate limiter: one row per key, shared by every serverless instance.
CREATE TABLE "rate_limits" (
  "key" text PRIMARY KEY NOT NULL,
  "count" integer NOT NULL CHECK ("count" > 0),
  "window_started_at" timestamp with time zone NOT NULL
);
