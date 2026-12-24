-- Incremental community database migration. No credentials, prompts or provider responses.
CREATE TABLE IF NOT EXISTS model_runs(
 run TEXT PRIMARY KEY, stamp INTEGER NOT NULL, events TEXT NOT NULL CHECK(json_valid(events))
);
CREATE INDEX IF NOT EXISTS model_runs_time ON model_runs(stamp);
CREATE TABLE IF NOT EXISTS storage_days(
 day TEXT PRIMARY KEY, stamp INTEGER NOT NULL, community INTEGER, briefs INTEGER
);
