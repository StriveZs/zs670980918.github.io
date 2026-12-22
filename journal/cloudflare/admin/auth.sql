-- Rows contain keyed digests, never addresses, plaintext codes or bearer tokens.
CREATE TABLE IF NOT EXISTS admin_challenges (
  id TEXT PRIMARY KEY,
  proof TEXT NOT NULL,
  issued INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK(attempts BETWEEN 0 AND 5),
  consumed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS admin_issued ON admin_challenges(issued);
CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY, expires INTEGER NOT NULL
);
